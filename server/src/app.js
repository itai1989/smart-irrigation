/*
 * Smart Irrigation System
 * Author: Itay Turjeman | ID: 303130538
 * Main Express application
 */

const express        = require('express');
const cors           = require('cors');
const path           = require('path');
require('dotenv').config();

const espRoutes      = require('./routes/esp');
const webRoutes      = require('./routes/web');
const mqttClient     = require('./mqtt/mqttClient');
const modeController = require('./modes/modeController');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve frontend static files
app.use(express.static(path.join(__dirname, '../../client')));

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/esp', espRoutes);
app.use('/api/web', webRoutes);

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Catch-all: serve frontend for any unknown route ───────────────────────────
app.get('*path', (req, res) => {
  res.sendFile(path.join(__dirname, '../../client', 'index.html'));
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`[Server] Running on http://localhost:${PORT}`);
  mqttClient.connect();
  modeController.start();
});

module.exports = app;
