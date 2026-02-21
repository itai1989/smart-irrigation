-- ============================================================
-- Smart Irrigation System - Database Schema
-- Author: Itay Turjeman | ID: 303130538
-- ============================================================

CREATE DATABASE IF NOT EXISTS smart_irrigation CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE smart_irrigation;

-- ----------------------------------------------------------------
-- Irrigation modes
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS modes (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(50) NOT NULL UNIQUE,  -- weather, soil_moisture, manual, scheduled
    description VARCHAR(255)
);

INSERT INTO modes (name, description) VALUES
    ('weather',       'Irrigation based on weather conditions'),
    ('soil_moisture', 'Irrigation based on soil moisture sensor'),
    ('manual',        'Manual control by user'),
    ('scheduled',     'Irrigation on a fixed time schedule');

-- ----------------------------------------------------------------
-- System state – single row, updated in real-time
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS system_state (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    current_mode    VARCHAR(50) NOT NULL DEFAULT 'manual',
    pump_active     BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

INSERT INTO system_state (current_mode, pump_active) VALUES ('manual', FALSE);

-- ----------------------------------------------------------------
-- Sensor readings (4 times/day from ESP)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sensor_readings (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    temperature     FLOAT,
    humidity        FLOAT,
    soil_moisture   FLOAT,
    light_level     FLOAT,
    recorded_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ----------------------------------------------------------------
-- Irrigation log – every pump activation/deactivation
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS irrigation_log (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    mode            VARCHAR(50) NOT NULL,
    started_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at        DATETIME,
    duration_sec    INT,
    water_liters    FLOAT DEFAULT 0,
    triggered_by    VARCHAR(50) DEFAULT 'system'  -- 'system' | 'user'
);

-- ----------------------------------------------------------------
-- Scheduled irrigations (Scheduled Mode)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schedules (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    time_of_day     TIME NOT NULL,
    days_of_week    VARCHAR(20) NOT NULL DEFAULT '1,2,3,4,5,6,7',  -- comma-separated 1=Mon..7=Sun
    duration_min    INT NOT NULL DEFAULT 10,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ----------------------------------------------------------------
-- Water consumption summary (daily)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS water_consumption (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    date            DATE NOT NULL UNIQUE,
    total_liters    FLOAT NOT NULL DEFAULT 0,
    total_duration_sec INT NOT NULL DEFAULT 0,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
