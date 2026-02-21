/*
 * Smart Irrigation System
 * Author: Itay Turjeman | ID: 303130538
 * Routes – WEB side (used by the frontend dashboard)
 *
 * GET  /api/web/status                 – system state + latest sensor reading
 * POST /api/web/mode                   – change irrigation mode
 * POST /api/web/pump                   – manual pump on/off
 * GET  /api/web/sensors                – sensor history
 * GET  /api/web/sensors/latest         – latest sensor reading
 * GET  /api/web/logs                   – irrigation log
 * GET  /api/web/water                  – water consumption (daily)
 * GET  /api/web/schedules              – list schedules
 * POST /api/web/schedules              – create schedule
 * PUT  /api/web/schedules/:id          – update schedule
 * DELETE /api/web/schedules/:id        – delete schedule
 */

const express       = require('express');
const router        = express.Router();
const stateModel    = require('../models/systemState');
const sensorModel   = require('../models/sensorReading');
const irrigLog      = require('../models/irrigationLog');
const scheduleModel = require('../models/schedule');
const mqtt          = require('../mqtt/mqttClient');
const db            = require('../db');

// Track active manual pump session
let manualSession   = null;
let manualStartTime = null;

// GET /api/web/status
router.get('/status', async (req, res) => {
  try {
    const state  = await stateModel.getState();
    const sensor = await sensorModel.getLatest();
    res.json({
      current_mode:   state.current_mode,
      mode:           state.current_mode,
      pump_active:    !!state.pump_active,
      mqtt_connected: mqtt.isConnected(),
      latest_sensor:  sensor || null,
      updated_at:     state.updated_at,
    });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/web/mode
router.post('/mode', async (req, res) => {
  try {
    const { mode } = req.body;
    const validModes = ['weather', 'soil_moisture', 'manual', 'scheduled'];

    if (!validModes.includes(mode)) {
      return res.status(400).json({ error: `Invalid mode. Valid: ${validModes.join(', ')}` });
    }

    await stateModel.updateState({ current_mode: mode });
    mqtt.publishMode(mode);

    res.json({ message: 'Mode updated', mode });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/web/pump  { action: "on" | "off", force: true|false }
router.post('/pump', async (req, res) => {
  try {
    const { action, force = false } = req.body;

    if (!['on', 'off'].includes(action)) {
      return res.status(400).json({ error: 'action must be "on" or "off"' });
    }

    if (action === 'on') {
      const sensor = await sensorModel.getLatest();

      // Sun protection: warn if light level is high (direct sunlight)
      if (sensor && sensor.light_level > 800 && !force) {
        return res.status(200).json({
          warning: true,
          message: 'לא מומלץ להפעיל המשאבה כרגע. האם תרצה להפעיל בכל זאת?',
          light_level: sensor.light_level,
        });
      }
    }

    const sent = mqtt.publishPumpCommand(action);

    // Update DB state and create irrigation log directly (don't wait for ESP confirmation)
    if (action === 'on') {
      await stateModel.updateState({ pump_active: true });
      if (!manualSession) {
        manualSession   = await irrigLog.startSession('manual', 'user');
        manualStartTime = Date.now();
      }
    } else {
      await stateModel.updateState({ pump_active: false });
      if (manualSession) {
        const durationSec = Math.round((Date.now() - manualStartTime) / 1000);
        const flowRate    = parseFloat(process.env.PUMP_FLOW_RATE || 2.5);
        const waterLiters = parseFloat(((durationSec / 60) * flowRate).toFixed(2));
        await irrigLog.endSession(manualSession, waterLiters);
        manualSession   = null;
        manualStartTime = null;
      } else {
        // Close any open log that has no ended_at (e.g. started by auto-mode)
        await db.query(
          `UPDATE irrigation_log
           SET ended_at     = NOW(),
               duration_sec = TIMESTAMPDIFF(SECOND, started_at, NOW()),
               water_liters = ROUND(TIMESTAMPDIFF(SECOND, started_at, NOW()) / 60 * ?, 2)
           WHERE ended_at IS NULL`,
          [parseFloat(process.env.PUMP_FLOW_RATE || 2.5)]
        );
      }
    }

    res.json({ message: `Pump command sent: ${action}`, mqtt_sent: sent, pump_active: action === 'on' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/web/sensors?limit=100&offset=0
router.get('/sensors', async (req, res) => {
  try {
    const limit  = parseInt(req.query.limit)  || 100;
    const offset = parseInt(req.query.offset) || 0;
    const rows   = await sensorModel.getAll({ limit, offset });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/web/sensors/latest
router.get('/sensors/latest', async (req, res) => {
  try {
    const row = await sensorModel.getLatest();
    if (!row) return res.status(404).json({ error: 'No sensor data yet' });
    res.json(row);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/web/logs?limit=100&offset=0
router.get('/logs', async (req, res) => {
  try {
    const limit  = parseInt(req.query.limit)  || 100;
    const offset = parseInt(req.query.offset) || 0;
    const rows   = await irrigLog.getAll({ limit, offset });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/web/water
router.get('/water', async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT * FROM water_consumption ORDER BY date DESC LIMIT 30'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/web/schedules
router.get('/schedules', async (req, res) => {
  try {
    const rows = await scheduleModel.getAll();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/web/schedules
router.post('/schedules', async (req, res) => {
  try {
    const { time_of_day, days_of_week, duration_min } = req.body;
    if (!time_of_day) return res.status(400).json({ error: 'time_of_day is required' });
    const id = await scheduleModel.create({ time_of_day, days_of_week, duration_min });
    res.status(201).json({ message: 'Schedule created', id });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/web/schedules/:id
router.put('/schedules/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await scheduleModel.update(id, req.body);
    res.json({ message: 'Schedule updated', id });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/web/schedules/:id
router.delete('/schedules/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await scheduleModel.remove(id);
    res.json({ message: 'Schedule deleted', id });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
