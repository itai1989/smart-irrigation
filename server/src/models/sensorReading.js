/*
 * Smart Irrigation System
 * Author: Itay Turjeman | ID: 303130538
 * Model: sensor_readings
 */

const db = require('../db');

async function create(data) {
  const { temperature, humidity, soil_moisture, light_level } = data;
  const [result] = await db.query(
    'INSERT INTO sensor_readings (temperature, humidity, soil_moisture, light_level) VALUES (?, ?, ?, ?)',
    [temperature, humidity, soil_moisture, light_level]
  );
  return result.insertId;
}

async function getLatest() {
  const [rows] = await db.query(
    'SELECT * FROM sensor_readings ORDER BY recorded_at DESC LIMIT 1'
  );
  return rows[0] || null;
}

async function getAll({ limit = 100, offset = 0 } = {}) {
  const [rows] = await db.query(
    'SELECT * FROM sensor_readings ORDER BY recorded_at DESC LIMIT ? OFFSET ?',
    [limit, offset]
  );
  return rows;
}

async function getByDateRange(from, to) {
  const [rows] = await db.query(
    'SELECT * FROM sensor_readings WHERE recorded_at BETWEEN ? AND ? ORDER BY recorded_at ASC',
    [from, to]
  );
  return rows;
}

module.exports = { create, getLatest, getAll, getByDateRange };
