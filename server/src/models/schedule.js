/*
 * Smart Irrigation System
 * Author: Itay Turjeman | ID: 303130538
 * Model: schedules
 */

const db = require('../db');

async function getAll() {
  const [rows] = await db.query('SELECT * FROM schedules ORDER BY time_of_day ASC');
  return rows;
}

async function getActive() {
  const [rows] = await db.query('SELECT * FROM schedules WHERE active = TRUE ORDER BY time_of_day ASC');
  return rows;
}

async function create(data) {
  const { time_of_day, days_of_week = '1,2,3,4,5,6,7', duration_min = 10 } = data;
  const [result] = await db.query(
    'INSERT INTO schedules (time_of_day, days_of_week, duration_min) VALUES (?, ?, ?)',
    [time_of_day, days_of_week, duration_min]
  );
  return result.insertId;
}

async function update(id, data) {
  const keys   = Object.keys(data).map(k => `${k} = ?`).join(', ');
  const values = [...Object.values(data), id];
  await db.query(`UPDATE schedules SET ${keys} WHERE id = ?`, values);
}

async function remove(id) {
  await db.query('DELETE FROM schedules WHERE id = ?', [id]);
}

module.exports = { getAll, getActive, create, update, remove };
