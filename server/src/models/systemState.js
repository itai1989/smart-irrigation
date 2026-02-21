/*
 * Smart Irrigation System
 * Author: Itay Turjeman | ID: 303130538
 * Model: system_state
 */

const db = require('../db');

async function getState() {
  const [rows] = await db.query('SELECT * FROM system_state LIMIT 1');
  return rows[0];
}

async function updateState(fields) {
  const keys   = Object.keys(fields).map(k => `${k} = ?`).join(', ');
  const values = Object.values(fields);
  await db.query(`UPDATE system_state SET ${keys} WHERE id = 1`, values);
  return getState();
}

module.exports = { getState, updateState };
