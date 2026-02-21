# 💧 מערכת השקיה חכמה – Smart Irrigation System

**קורס:** IOT_E2E  
**מגיש:** איתי תורג'מן | ת.ז. 303130538

---

## תיאור הפרויקט

מערכת השקיה חכמה המבוססת על בקר **ESP8266/ESP32**, חיישנים (טמפרטורה, לחות, לחות אדמה, אור), שרת **Node.js** עם **REST API** מלא, תקשורת **MQTT**, בסיס נתונים **MySQL**, ודשבורד ווב בזמן אמת.

---

## מבנה הפרויקט

```
smart-irrigation/
├── esp/
│   └── smart_irrigation/
│       └── smart_irrigation.ino   # קוד Arduino לבקר ESP
├── server/
│   ├── src/
│   │   ├── app.js                 # נקודת כניסה לשרת
│   │   ├── db.js                  # חיבור MySQL
│   │   ├── routes/
│   │   │   ├── esp.js             # ראוטים של ESP
│   │   │   └── web.js             # ראוטים של WEB
│   │   ├── models/                # מודלים של בסיס הנתונים
│   │   ├── mqtt/
│   │   │   └── mqttClient.js      # MQTT handler
│   │   └── modes/
│   │       └── modeController.js  # לוגיקת מצבי השקיה
│   ├── .env.example
│   └── package.json
├── client/
│   ├── index.html                 # דשבורד ווב
│   └── src/
│       ├── style.css
│       └── app.js
├── database/
│   └── schema.sql                 # סכמת MySQL
└── README.md
```

---

## מצבי פעולה

| מצב | תיאור |
|-----|-------|
| **Weather** | השקיה לפי עונה – קיץ: 3 פעמים/יום, חורף: 2 פעמים/יום |
| **Soil Moisture** | השקיה אוטומטית כשלחות האדמה יורדת מתחת לסף |
| **Manual** | שליטה ידנית מלאה דרך הדשבורד |
| **Scheduled** | השקיה לפי לוח זמנים קבוע |

---

## הגנת מים מאידוי

המשאבה **לא תופעל** כשעוצמת האור גבוהה (אור שמש ישיר).  
במצב ידני – תוצג אזהרה למשתמש עם אפשרות להפעיל בכל זאת.

---

## REST API

### ESP Routes (`/api/esp/`)
| Method | Endpoint | תיאור |
|--------|----------|-------|
| POST | `/api/esp/sensors` | קבלת נתוני חיישנים מה-ESP |
| POST | `/api/esp/pump/status` | עדכון מצב המשאבה מה-ESP |
| GET  | `/api/esp/config` | ESP מושך את ההגדרות הנוכחיות |
| GET  | `/api/esp/mode` | ESP מושך את המצב הנוכחי |

### WEB Routes (`/api/web/`)
| Method | Endpoint | תיאור |
|--------|----------|-------|
| GET  | `/api/web/status` | מצב מערכת + קריאת חיישן אחרונה |
| POST | `/api/web/mode` | שינוי מצב פעולה |
| POST | `/api/web/pump` | הפעלה/כיבוי ידני של המשאבה |
| GET  | `/api/web/sensors` | היסטוריית קריאות חיישנים |
| GET  | `/api/web/sensors/latest` | קריאת חיישן אחרונה |
| GET  | `/api/web/logs` | לוג השקיות |
| GET  | `/api/web/water` | צריכת מים יומית |
| GET  | `/api/web/schedules` | רשימת לוחות זמנים |
| POST | `/api/web/schedules` | יצירת לוח זמנים חדש |
| PUT  | `/api/web/schedules/:id` | עדכון לוח זמנים |
| DELETE | `/api/web/schedules/:id` | מחיקת לוח זמנים |

---

## MQTT Topics

| כיוון | Topic | תיאור |
|-------|-------|-------|
| ESP → Server | `irrigation/sensors` | נתוני חיישנים |
| ESP → Server | `irrigation/pump/status` | אישור מצב משאבה |
| ESP → Server | `irrigation/esp/ready` | ESP אתחל |
| Server → ESP | `irrigation/pump/command` | פקודת הפעלה/כיבוי |
| Server → ESP | `irrigation/mode/set` | שינוי מצב |
| Server → ESP | `irrigation/config` | הגדרות |

---

## הוראות הפעלה

### דרישות מקדימות
- Node.js v18+
- MySQL 8+
- MQTT Broker (Mosquitto)
- Arduino IDE עם ESP8266/ESP32 board

### 1. בסיס נתונים
```bash
mysql -u root -p < database/schema.sql
```

### 2. שרת
```bash
cd server
cp .env.example .env
# ערוך את .env עם פרטי החיבור שלך
npm install
npm run dev
```

### 3. ESP
1. פתח `esp/smart_irrigation/smart_irrigation.ino` ב-Arduino IDE
2. עדכן `WIFI_SSID`, `WIFI_PASSWORD`, `SERVER_URL`, `MQTT_SERVER`
3. העלה לבקר

### 4. דשבורד
פתח דפדפן בכתובת: `http://localhost:3000`

---

## חומרה נדרשת

| רכיב | פין |
|------|-----|
| DHT22 (טמפ' ולחות) | D4 |
| חיישן לחות אדמה | A0 |
| LDR (חיישן אור) | A1/GPIO35 |
| ממסר (משאבה) | D5 |
