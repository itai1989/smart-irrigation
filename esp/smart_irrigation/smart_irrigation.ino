/*
 * ============================================================
 * Smart Irrigation System – ESP Firmware
 * Author : Itay Turjeman
 * ID     : 303130538
 * Course : IOT_E2E
 * ============================================================
 *
 * Hardware:
 *   - ESP8266 / ESP32
 *   - DHT22  → temperature & humidity  (pin D4)
 *   - Soil moisture sensor (analog)    (pin A0)
 *   - LDR / light sensor (analog)      (pin A1 – ESP32 only)
 *   - Relay module for pump            (pin D5)
 *
 * Communication:
 *   - WiFi + MQTT broker
 *   - REST API fallback (HTTP POST to server)
 *
 * MQTT Topics:
 *   Publish:
 *     irrigation/sensors        – sensor readings
 *     irrigation/pump/status    – pump on/off confirmation
 *     irrigation/esp/ready      – boot notification
 *   Subscribe:
 *     irrigation/pump/command   – { "action": "on" | "off" }
 *     irrigation/mode/set       – { "mode": "weather" | "soil_moisture" | "manual" | "scheduled" }
 *     irrigation/config         – configuration from server
 * ============================================================
 */

#include <Arduino.h>
#include <DHT.h>
#include <ArduinoJson.h>

#ifdef ESP32
  #include <WiFi.h>
  #include <HTTPClient.h>
#else
  #include <ESP8266WiFi.h>
  #include <ESP8266HTTPClient.h>
#endif

#include <PubSubClient.h>

// ── Pin definitions ───────────────────────────────────────────
#define DHT_PIN         4       // D4 – DHT22 data
#define DHT_TYPE        DHT22
#define SOIL_PIN        A0      // Analog – soil moisture
#define LIGHT_PIN       35      // Analog – LDR (ESP32 GPIO35)
#define PUMP_RELAY_PIN  5       // D5 – relay IN

// ── WiFi credentials ──────────────────────────────────────────
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// ── Server & MQTT ─────────────────────────────────────────────
const char* SERVER_URL    = "http://192.168.1.100:3000";  // update to your server IP
const char* MQTT_SERVER   = "192.168.1.100";              // update to your broker IP
const int   MQTT_PORT     = 1883;
const char* MQTT_CLIENT   = "esp-irrigation-01";

// ── MQTT Topics ───────────────────────────────────────────────
const char* TOPIC_SENSORS       = "irrigation/sensors";
const char* TOPIC_PUMP_STATUS   = "irrigation/pump/status";
const char* TOPIC_ESP_READY     = "irrigation/esp/ready";
const char* TOPIC_PUMP_CMD      = "irrigation/pump/command";
const char* TOPIC_MODE_SET      = "irrigation/mode/set";
const char* TOPIC_CONFIG        = "irrigation/config";

// ── Timing ────────────────────────────────────────────────────
const unsigned long SENSOR_INTERVAL = 6UL * 60 * 60 * 1000;  // 6h → 4 readings/day
unsigned long lastSensorSend = 0;

// ── State ─────────────────────────────────────────────────────
String currentMode = "manual";
bool   pumpActive  = false;

// ── Objects ───────────────────────────────────────────────────
DHT        dht(DHT_PIN, DHT_TYPE);
WiFiClient wifiClient;
PubSubClient mqttClient(wifiClient);

// ═════════════════════════════════════════════════════════════
// SETUP
// ═════════════════════════════════════════════════════════════
void setup() {
  Serial.begin(115200);
  delay(500);

  pinMode(PUMP_RELAY_PIN, OUTPUT);
  digitalWrite(PUMP_RELAY_PIN, LOW);  // pump off on boot

  dht.begin();
  connectWiFi();

  mqttClient.setServer(MQTT_SERVER, MQTT_PORT);
  mqttClient.setCallback(onMqttMessage);
  mqttClient.setBufferSize(512);

  connectMQTT();
  publishReady();
}

// ═════════════════════════════════════════════════════════════
// LOOP
// ═════════════════════════════════════════════════════════════
void loop() {
  if (!mqttClient.connected()) {
    connectMQTT();
  }
  mqttClient.loop();

  unsigned long now = millis();
  if (now - lastSensorSend >= SENSOR_INTERVAL || lastSensorSend == 0) {
    readAndSendSensors();
    lastSensorSend = now;
  }
}

// ═════════════════════════════════════════════════════════════
// WiFi
// ═════════════════════════════════════════════════════════════
void connectWiFi() {
  Serial.print("[WiFi] Connecting to ");
  Serial.println(WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    Serial.print(".");
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[WiFi] Connected! IP: " + WiFi.localIP().toString());
  } else {
    Serial.println("\n[WiFi] Failed to connect – restarting");
    ESP.restart();
  }
}

// ═════════════════════════════════════════════════════════════
// MQTT
// ═════════════════════════════════════════════════════════════
void connectMQTT() {
  int attempts = 0;
  while (!mqttClient.connected() && attempts < 5) {
    Serial.print("[MQTT] Connecting...");
    if (mqttClient.connect(MQTT_CLIENT)) {
      Serial.println(" connected");
      mqttClient.subscribe(TOPIC_PUMP_CMD);
      mqttClient.subscribe(TOPIC_MODE_SET);
      mqttClient.subscribe(TOPIC_CONFIG);
    } else {
      Serial.print(" failed, rc=");
      Serial.println(mqttClient.state());
      delay(3000);
      attempts++;
    }
  }
}

void publishReady() {
  StaticJsonDocument<128> doc;
  doc["version"] = "1.0.0";
  doc["mode"]    = currentMode;
  char buf[128];
  serializeJson(doc, buf);
  mqttClient.publish(TOPIC_ESP_READY, buf, true);
  Serial.println("[MQTT] Published ready");
}

// ═════════════════════════════════════════════════════════════
// MQTT Callback
// ═════════════════════════════════════════════════════════════
void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  String topicStr(topic);
  String msg;
  for (unsigned int i = 0; i < length; i++) msg += (char)payload[i];

  Serial.println("[MQTT] Message on " + topicStr + ": " + msg);

  StaticJsonDocument<256> doc;
  DeserializationError err = deserializeJson(doc, msg);
  if (err) {
    Serial.println("[MQTT] JSON parse error: " + String(err.c_str()));
    return;
  }

  if (topicStr == TOPIC_PUMP_CMD) {
    String action = doc["action"].as<String>();
    if (action == "on")  setPump(true);
    if (action == "off") setPump(false);
  }

  if (topicStr == TOPIC_MODE_SET) {
    String mode = doc["mode"].as<String>();
    currentMode = mode;
    Serial.println("[Mode] Changed to: " + currentMode);
  }

  if (topicStr == TOPIC_CONFIG) {
    Serial.println("[Config] Received config from server");
    // If server requests a sensor sample, send immediately
    if (doc.containsKey("request") && String(doc["request"].as<String>()) == "sensor_sample") {
      Serial.println("[Config] Sensor sample requested – sending now");
      readAndSendSensors();
      lastSensorSend = millis(); // reset timer
    }
  }
}

// ═════════════════════════════════════════════════════════════
// Pump control
// ═════════════════════════════════════════════════════════════
void setPump(bool on) {
  pumpActive = on;
  digitalWrite(PUMP_RELAY_PIN, on ? HIGH : LOW);

  StaticJsonDocument<64> doc;
  doc["status"] = on ? "on" : "off";
  char buf[64];
  serializeJson(doc, buf);
  mqttClient.publish(TOPIC_PUMP_STATUS, buf);

  Serial.println(String("[Pump] ") + (on ? "ON" : "OFF"));
}

// ═════════════════════════════════════════════════════════════
// Sensors
// ═════════════════════════════════════════════════════════════
void readAndSendSensors() {
  float temperature = dht.readTemperature();
  float humidity    = dht.readHumidity();

  if (isnan(temperature) || isnan(humidity)) {
    Serial.println("[Sensors] DHT read failed");
    return;
  }

  // Soil moisture: raw analog → map to 0-100%
  // Dry = ~3000 (ESP32) / ~1023 (ESP8266), Wet = ~1000 / ~300
  int   soilRaw      = analogRead(SOIL_PIN);
  float soilMoisture = map(soilRaw, 3000, 1000, 0, 100);
  soilMoisture       = constrain(soilMoisture, 0, 100);

  // Light level: raw analog → 0-1023
  int lightLevel = analogRead(LIGHT_PIN);

  Serial.printf("[Sensors] Temp: %.1f°C  Hum: %.1f%%  Soil: %.1f%%  Light: %d\n",
                temperature, humidity, soilMoisture, lightLevel);

  // Publish via MQTT
  StaticJsonDocument<256> doc;
  doc["temperature"]   = temperature;
  doc["humidity"]      = humidity;
  doc["soil_moisture"] = soilMoisture;
  doc["light_level"]   = lightLevel;
  char buf[256];
  serializeJson(doc, buf);
  mqttClient.publish(TOPIC_SENSORS, buf);

  // Also send via REST API as fallback
  sendSensorsHTTP(temperature, humidity, soilMoisture, lightLevel);
}

void sendSensorsHTTP(float temp, float hum, float soil, int light) {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  String url = String(SERVER_URL) + "/api/esp/sensors";
  http.begin(wifiClient, url);
  http.addHeader("Content-Type", "application/json");

  StaticJsonDocument<256> doc;
  doc["temperature"]   = temp;
  doc["humidity"]      = hum;
  doc["soil_moisture"] = soil;
  doc["light_level"]   = light;
  String body;
  serializeJson(doc, body);

  int code = http.POST(body);
  if (code > 0) {
    Serial.println("[HTTP] Sensor POST response: " + String(code));
  } else {
    Serial.println("[HTTP] Sensor POST failed: " + http.errorToString(code));
  }
  http.end();
}
