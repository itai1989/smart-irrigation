/*
 * Smart Irrigation System
 * Author: Itay Turjeman | ID: 303130538
 * MQTT Client – handles all communication with the ESP
 *
 * Topics (ESP → Server):
 *   irrigation/sensors        – sensor readings (temp, humidity, soil, light)
 *   irrigation/pump/status    – pump on/off confirmation from ESP
 *   irrigation/esp/ready      – ESP boot notification
 *
 * Topics (Server → ESP):
 *   irrigation/pump/command   – turn pump on/off  { action: "on"|"off" }
 *   irrigation/mode/set       – change mode       { mode: "weather"|"soil_moisture"|"manual"|"scheduled" }
 *   irrigation/config         – send config to ESP
 */

const mqtt          = require('mqtt');
const sensorModel   = require('../models/sensorReading');
const stateModel    = require('../models/systemState');
const irrigationLog = require('../models/irrigationLog');
require('dotenv').config();

let client        = null;
let activeSession = null;   // id of current irrigation_log row
let pumpStartTime = null;

function connect() {
  const brokerUrl = `mqtt://${process.env.MQTT_HOST || 'localhost'}:${process.env.MQTT_PORT || 1883}`;

  const options = {
    clientId:  `smart-irrigation-server-${Math.random().toString(16).slice(2, 8)}`,
    clean:     true,
    reconnectPeriod: 5000,
    connectTimeout: 10000,
  };

  if (process.env.MQTT_USERNAME) {
    options.username = process.env.MQTT_USERNAME;
    options.password = process.env.MQTT_PASSWORD;
  }

  client = mqtt.connect(brokerUrl, options);

  client.on('connect', () => {
    console.log('[MQTT] Connected to broker:', brokerUrl);
    client.subscribe('irrigation/sensors',     { qos: 1 });
    client.subscribe('irrigation/pump/status', { qos: 1 });
    client.subscribe('irrigation/esp/ready',   { qos: 1 });
  });

  client.on('message', async (topic, payload) => {
    try {
      const data = JSON.parse(payload.toString());
      await handleMessage(topic, data);
    } catch (err) {
      console.error('[MQTT] Failed to parse message on topic', topic, err.message);
    }
  });

  client.on('error',       err  => console.error('[MQTT] Error:', err.message));
  client.on('reconnect',   ()   => console.log('[MQTT] Reconnecting...'));
  client.on('disconnect',  ()   => console.log('[MQTT] Disconnected'));
}

async function handleMessage(topic, data) {
  switch (topic) {

    case 'irrigation/sensors': {
      await sensorModel.create({
        temperature:   data.temperature,
        humidity:      data.humidity,
        soil_moisture: data.soil_moisture,
        light_level:   data.light_level,
      });
      console.log('[MQTT] Sensor reading saved:', data);
      break;
    }

    case 'irrigation/pump/status': {
      const state = await stateModel.getState();

      if (data.status === 'on' && !activeSession) {
        activeSession = await irrigationLog.startSession(state.current_mode, 'system');
        pumpStartTime = Date.now();
        await stateModel.updateState({ pump_active: true });
        console.log('[MQTT] Pump ON – session started, log id:', activeSession);
      }

      if (data.status === 'off' && activeSession) {
        const durationSec  = Math.round((Date.now() - pumpStartTime) / 1000);
        const flowRate     = parseFloat(process.env.PUMP_FLOW_RATE || 2.5);
        const waterLiters  = parseFloat(((durationSec / 60) * flowRate).toFixed(2));
        await irrigationLog.endSession(activeSession, waterLiters);
        await stateModel.updateState({ pump_active: false });
        console.log(`[MQTT] Pump OFF – session ended. Duration: ${durationSec}s, Water: ${waterLiters}L`);
        activeSession = null;
        pumpStartTime = null;
      }
      break;
    }

    case 'irrigation/esp/ready': {
      console.log('[MQTT] ESP is ready, firmware version:', data.version || 'unknown');
      const state = await stateModel.getState();
      publishMode(state.current_mode);
      break;
    }
  }
}

function publishPumpCommand(action) {
  if (!client || !client.connected) {
    console.warn('[MQTT] Cannot publish – not connected');
    return false;
  }
  client.publish('irrigation/pump/command', JSON.stringify({ action }), { qos: 1 });
  console.log('[MQTT] Pump command sent:', action);
  return true;
}

function publishMode(mode) {
  if (!client || !client.connected) {
    console.warn('[MQTT] Cannot publish – not connected');
    return false;
  }
  client.publish('irrigation/mode/set', JSON.stringify({ mode }), { qos: 1 });
  console.log('[MQTT] Mode set sent:', mode);
  return true;
}

function publishConfig(config) {
  if (!client || !client.connected) return false;
  client.publish('irrigation/config', JSON.stringify(config), { qos: 1 });
  return true;
}

function isConnected() {
  return client && client.connected;
}

module.exports = { connect, publishPumpCommand, publishMode, publishConfig, isConnected };
