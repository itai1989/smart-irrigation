/*
 * Smart Irrigation System
 * Author: Itay Turjeman | ID: 303130538
 * Mode Controller – runs on a cron job every minute
 * Decides whether to turn the pump on/off based on the active mode
 */

const cron          = require('node-cron');
const stateModel    = require('../models/systemState');
const sensorModel   = require('../models/sensorReading');
const scheduleModel = require('../models/schedule');
const mqtt          = require('../mqtt/mqttClient');

// ── helpers ──────────────────────────────────────────────────────────────────

function isSafeToIrrigate(lightLevel) {
  // Protect water from evaporation: only irrigate in shade / night / morning
  // Light level > 800 = direct sunlight → not safe
  return lightLevel === null || lightLevel === undefined || lightLevel <= 800;
}

function getCurrentSeason() {
  const month = new Date().getMonth() + 1; // 1-12
  return (month >= 4 && month <= 9) ? 'summer' : 'winter';
}

// Weather mode: irrigate N times/day for M hours each
// Summer: 3 times/day, 3 hours each → every 8h, 180 min duration
// Winter: 2 times/day, 2 hours each → every 12h, 120 min duration
const WEATHER_SCHEDULE = {
  summer: { intervalHours: 8,  durationMin: 180 },
  winter: { intervalHours: 12, durationMin: 120 },
};

let weatherLastRun = null;  // timestamp of last weather-mode irrigation start

// ── main tick (called every minute by cron) ───────────────────────────────────

async function tick() {
  try {
    const state  = await stateModel.getState();
    const sensor = await sensorModel.getLatest();
    const light  = sensor ? sensor.light_level : null;
    const now    = new Date();

    switch (state.current_mode) {

      case 'weather':
        await handleWeatherMode(state, light, now);
        break;

      case 'soil_moisture':
        await handleSoilMoistureMode(state, sensor);
        break;

      case 'scheduled':
        await handleScheduledMode(state, light, now);
        break;

      case 'manual':
        // Manual mode: no automatic decisions
        break;
    }
  } catch (err) {
    console.error('[ModeController] tick error:', err.message);
  }
}

// ── Weather Mode ──────────────────────────────────────────────────────────────

async function handleWeatherMode(state, light, now) {
  const season   = getCurrentSeason();
  const schedule = WEATHER_SCHEDULE[season];
  const intervalMs = schedule.intervalHours * 60 * 60 * 1000;

  const shouldStart = !state.pump_active &&
    (!weatherLastRun || (now - weatherLastRun) >= intervalMs);

  if (shouldStart) {
    if (!isSafeToIrrigate(light)) {
      console.log('[WeatherMode] Skipping – direct sunlight detected');
      return;
    }
    console.log(`[WeatherMode] Starting irrigation (${season}), duration: ${schedule.durationMin} min`);
    mqtt.publishPumpCommand('on');
    weatherLastRun = now;

    // Schedule auto-off after duration
    setTimeout(() => {
      mqtt.publishPumpCommand('off');
      console.log('[WeatherMode] Auto-off after', schedule.durationMin, 'min');
    }, schedule.durationMin * 60 * 1000);
  }
}

// ── Soil Moisture Mode ────────────────────────────────────────────────────────

const SOIL_MOISTURE_THRESHOLD = 30; // % – irrigate when below this value
const SOIL_MOISTURE_TARGET    = 60; // % – stop when above this value

async function handleSoilMoistureMode(state, sensor) {
  if (!sensor) return;

  const moisture = sensor.soil_moisture;

  if (!state.pump_active && moisture < SOIL_MOISTURE_THRESHOLD) {
    if (!isSafeToIrrigate(sensor.light_level)) {
      console.log('[SoilMode] Skipping – direct sunlight detected');
      return;
    }
    console.log(`[SoilMode] Soil dry (${moisture}%) – turning pump ON`);
    mqtt.publishPumpCommand('on');
  }

  if (state.pump_active && moisture >= SOIL_MOISTURE_TARGET) {
    console.log(`[SoilMode] Soil moist enough (${moisture}%) – turning pump OFF`);
    mqtt.publishPumpCommand('off');
  }
}

// ── Scheduled Mode ────────────────────────────────────────────────────────────

async function handleScheduledMode(state, light, now) {
  if (state.pump_active) return;

  const schedules = await scheduleModel.getActive();
  const currentDay  = now.getDay() || 7;  // 1=Mon..7=Sun
  const currentTime = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;

  for (const s of schedules) {
    const days = s.days_of_week.split(',').map(Number);
    const schedTime = s.time_of_day.slice(0, 5); // "HH:MM"

    if (days.includes(currentDay) && schedTime === currentTime) {
      if (!isSafeToIrrigate(light)) {
        console.log('[ScheduledMode] Skipping – direct sunlight detected');
        return;
      }
      console.log(`[ScheduledMode] Scheduled irrigation at ${currentTime}, duration: ${s.duration_min} min`);
      mqtt.publishPumpCommand('on');

      setTimeout(() => {
        mqtt.publishPumpCommand('off');
        console.log('[ScheduledMode] Auto-off after', s.duration_min, 'min');
      }, s.duration_min * 60 * 1000);

      break; // only trigger once per tick
    }
  }
}

// ── start ─────────────────────────────────────────────────────────────────────

function start() {
  cron.schedule('* * * * *', tick);
  console.log('[ModeController] Started – checking every minute');
}

module.exports = { start };
