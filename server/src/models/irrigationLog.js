/*
 * Smart Irrigation System
 * Author: Itay Turjeman | ID: 303130538
 * Model: irrigation_log
 */

const db = require('../db');

async function startSession(mode, triggeredBy = 'system') {
  const [result] = await db.query(
    'INSERT INTO irrigation_log (mode, triggered_by) VALUES (?, ?)',
    [mode, triggeredBy]
  );
  return result.insertId;
}

async function endSession(id, waterLiters) {
  const [rows] = await db.query(
    `UPDATE irrigation_log
     SET ended_at = NOW(),
         duration_sec = TIMESTAMPDIFF(SECOND, started_at, NOW()),
         water_liters = ?
     WHERE id = ?`,
    [waterLiters, id]
  );

  // Fetch actual duration_sec from DB for accurate daily consumption
  const [log] = await db.query('SELECT duration_sec FROM irrigation_log WHERE id = ?', [id]);
  const durationSec = log[0]?.duration_sec || 0;
  await updateDailyConsumption(waterLiters, durationSec);
}

async function updateDailyConsumption(liters, durationSec = 0) {
  await db.query(
    `INSERT INTO water_consumption (date, total_liters, total_duration_sec)
     VALUES (CURDATE(), ?, ?)
     ON DUPLICATE KEY UPDATE
       total_liters       = total_liters       + VALUES(total_liters),
       total_duration_sec = total_duration_sec + VALUES(total_duration_sec)`,
    [liters, durationSec]
  );
}

async function getAll({ limit = 100, offset = 0 } = {}) {
  const [rows] = await db.query(
    'SELECT * FROM irrigation_log ORDER BY started_at DESC LIMIT ? OFFSET ?',
    [limit, offset]
  );
  return rows;
}

async function getById(id) {
  const [rows] = await db.query('SELECT * FROM irrigation_log WHERE id = ?', [id]);
  return rows[0] || null;
}

module.exports = { startSession, endSession, getAll, getById };
