/*
 * Smart Irrigation System
 * Author: Itay Turjeman | ID: 303130538
 * Routes – ESP side (used by the microcontroller)
 *
 * POST /api/esp/sensors          – receive sensor data
 * POST /api/esp/pump/status      – receive pump on/off confirmation
 * GET  /api/esp/config           – ESP fetches its current config
 * GET  /api/esp/mode             – ESP fetches the current mode
 */

const express     = require('express');
const router      = express.Router();
const sensorModel = require('../models/sensorReading');
const stateModel  = require('../models/systemState');
const irrigLog    = require('../models/irrigationLog');
const mqtt        = require('../mqtt/mqttClient');
require('dotenv').config();

let activeSession = null;
let pumpStartTime = null;

// POST /api/esp/sensors
router.post('/sensors', async (req, res) => {
  try {
    const { temperature, humidity, soil_moisture, light_level } = req.body;

    if (temperature === undefined || humidity === undefined) {
      return res.status(400).json({ error: 'Missing required sensor fields' });
    }

    const id = await sensorModel.create({ temperature, humidity, soil_moisture, light_level });
    res.status(201).json({ message: 'Sensor data saved', id });
  } catch (err) {
    console.error('[ESP Route] /sensors error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/esp/pump/status
router.post('/pump/status', async (req, res) => {
  try {
    const { status } = req.body;  // "on" | "off"
    const state = await stateModel.getState();

    if (status === 'on' && !activeSession) {
      activeSession = await irrigLog.startSession(state.current_mode, 'system');
      pumpStartTime = Date.now();
      await stateModel.updateState({ pump_active: true });
    }

    if (status === 'off' && activeSession) {
      const durationSec = Math.round((Date.now() - pumpStartTime) / 1000);
      const flowRate    = parseFloat(process.env.PUMP_FLOW_RATE || 2.5);
      const waterLiters = parseFloat(((durationSec / 60) * flowRate).toFixed(2));
      await irrigLog.endSession(activeSession, waterLiters);
      await stateModel.updateState({ pump_active: false });
      activeSession = null;
      pumpStartTime = null;
    }

    res.json({ message: 'Pump status updated', status });
  } catch (err) {
    console.error('[ESP Route] /pump/status error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/esp/config
router.get('/config', async (req, res) => {
  try {
    const state = await stateModel.getState();
    res.json({
      mode:        state.current_mode,
      pump_active: state.pump_active,
      flow_rate:   parseFloat(process.env.PUMP_FLOW_RATE || 2.5),
    });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/esp/mode
router.get('/mode', async (req, res) => {
  try {
    const state = await stateModel.getState();
    res.json({ mode: state.current_mode });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
