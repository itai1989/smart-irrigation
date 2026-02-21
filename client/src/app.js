/*
 * Smart Irrigation System – Frontend Dashboard
 * Author: Itay Turjeman | ID: 303130538
 */

const API = '/api/web';

// ── State ─────────────────────────────────────────────────────
let currentMode  = 'manual';
let pumpActive   = false;
let pollInterval = null;
let modeChanging = false; // prevent poll from overriding mode during save

// ── Init ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initClock();
  initTabs();
  initModeSelector();
  initPumpControls();
  initSchedules();
  fetchAll();
  pollInterval = setInterval(() => {
    fetchStatus();
    fetchLogs();
    fetchWater();
  }, 8000);
});

// ── Clock ─────────────────────────────────────────────────────
function initClock() {
  const el = document.getElementById('clock');
  function tick() { el.textContent = new Date().toLocaleTimeString('he-IL'); }
  tick();
  setInterval(tick, 1000);
}

// ── Tabs ──────────────────────────────────────────────────────
function initTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
    });
  });
}

// ── Mode selector – auto-save on change ───────────────────────
function initModeSelector() {
  const select    = document.getElementById('mode-select');
  const saving    = document.getElementById('mode-saving');
  const indicator = document.getElementById('mode-indicator');

  // Show/hide panels immediately when dropdown changes
  select.addEventListener('change', async (e) => {
    const mode = e.target.value;
    updateModeUI(mode);

    // Auto-save to server
    modeChanging = true;
    saving.style.display = 'inline';
    indicator.textContent = '';
    try {
      const res  = await fetch(`${API}/mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (res.ok) {
        currentMode = mode;
        indicator.textContent = `✓ ${modeLabel(mode)} פעיל`;
        showToast(`מצב עודכן: ${modeLabel(mode)}`, 'success');
      } else {
        showToast(data.error || 'שגיאה', 'error');
      }
    } catch {
      showToast('שגיאת רשת', 'error');
    } finally {
      saving.style.display = 'none';
      modeChanging = false;
    }
  });
}

function updateModeUI(mode) {
  document.getElementById('mode-select').value = mode;
  const manualControls = document.getElementById('manual-controls');
  const schedulesPanel = document.getElementById('schedules-panel');
  manualControls.style.display = mode === 'manual'    ? 'flex'  : 'none';
  schedulesPanel.style.display = mode === 'scheduled' ? 'block' : 'none';
}

// ── Pump controls ─────────────────────────────────────────────
function initPumpControls() {
  document.getElementById('pump-on-btn').addEventListener('click',  () => sendPumpCommand('on',  false));
  document.getElementById('pump-off-btn').addEventListener('click', () => sendPumpCommand('off', false));
  document.getElementById('force-on-btn').addEventListener('click', () => {
    closeModal();
    sendPumpCommand('on', true);
  });
  document.getElementById('cancel-pump-btn').addEventListener('click', closeModal);
}

async function sendPumpCommand(action, force) {
  try {
    const res  = await fetch(`${API}/pump`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, force }),
    });
    const data = await res.json();

    if (res.ok && data.warning) {
      document.getElementById('sun-warning-text').textContent = data.message;
      document.getElementById('sun-warning-modal').classList.remove('hidden');
      return;
    }

    if (res.ok) {
      // Update pump card immediately
      const isOn = action === 'on';
      pumpActive = isOn;
      const pumpCard   = document.getElementById('pump-card');
      const pumpStatus = document.getElementById('pump-status');
      pumpCard.className     = `card card-pump pump-${isOn ? 'on' : 'off'}`;
      pumpStatus.textContent = isOn ? 'פועלת' : 'כבויה';

      showToast(`משאבה ${isOn ? 'הופעלה ✅' : 'כובתה ⛔'}`, 'success');

      // When turning OFF – server already awaited endSession before responding,
      // so DB is updated. Fetch logs immediately.
      // When turning ON  – log entry just opened, small delay is fine.
      if (!isOn) {
        fetchLogs();
        fetchWater();
      } else {
        setTimeout(() => { fetchLogs(); }, 500);
      }
    } else {
      showToast(data.error || 'שגיאה', 'error');
    }
  } catch {
    showToast('שגיאת רשת', 'error');
  }
}

function closeModal() {
  document.getElementById('sun-warning-modal').classList.add('hidden');
}

// ── Schedules ─────────────────────────────────────────────────
function initSchedules() {
  document.getElementById('add-schedule-btn').addEventListener('click', addSchedule);
}

async function addSchedule() {
  const timeEl     = document.getElementById('sched-time');
  const durationEl = document.getElementById('sched-duration');
  const daysEl     = document.getElementById('sched-days');

  const time     = timeEl.value;
  const duration = durationEl.value;
  const days     = daysEl.value;

  if (!time) { showToast('יש לבחור שעה', 'error'); return; }

  try {
    const res = await fetch(`${API}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ time_of_day: time, duration_min: parseInt(duration), days_of_week: days }),
    });
    if (res.ok) {
      showToast('לוח זמנים נוסף ✅', 'success');
      // Clear form
      timeEl.value     = '';
      durationEl.value = '10';
      daysEl.value     = '1,2,3,4,5,6,7';
      fetchSchedules();
    }
  } catch {
    showToast('שגיאת רשת', 'error');
  }
}

async function deleteSchedule(id) {
  try {
    await fetch(`${API}/schedules/${id}`, { method: 'DELETE' });
    showToast('לוח זמנים נמחק', 'success');
    fetchSchedules();
  } catch {
    showToast('שגיאת רשת', 'error');
  }
}

async function toggleSchedule(id, active) {
  try {
    await fetch(`${API}/schedules/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: active ? 1 : 0 }),
    });
    fetchSchedules();
  } catch {
    showToast('שגיאת רשת', 'error');
  }
}

// ── Fetch functions ───────────────────────────────────────────
async function fetchAll() {
  await Promise.all([fetchStatus(), fetchLogs(), fetchWater(), fetchSchedules()]);
}

async function fetchStatus() {
  try {
    const res  = await fetch(`${API}/status`);
    const data = await res.json();

    pumpActive = data.pump_active;

    // Only sync mode from server if not currently saving a mode change
    if (!modeChanging) {
      currentMode = data.current_mode;
      updateModeUI(currentMode);

      // Update mode indicator
      const indicator = document.getElementById('mode-indicator');
      if (indicator) indicator.textContent = `✓ ${modeLabel(currentMode)} פעיל`;
    }

    // Pump card
    const pumpCard   = document.getElementById('pump-card');
    const pumpStatus = document.getElementById('pump-status');
    pumpCard.className     = `card card-pump pump-${pumpActive ? 'on' : 'off'}`;
    pumpStatus.textContent = pumpActive ? 'פועלת' : 'כבויה';

    // MQTT badge
    const mqttBadge = document.getElementById('mqtt-badge');
    mqttBadge.textContent = data.mqtt_connected ? 'MQTT מחובר' : 'MQTT מנותק';
    mqttBadge.className   = `badge badge-${data.mqtt_connected ? 'on' : 'off'}`;

    // Sensors
    if (data.latest_sensor) {
      const s = data.latest_sensor;
      document.getElementById('temp-val').textContent  = `${s.temperature?.toFixed(1) ?? '--'}°C`;
      document.getElementById('hum-val').textContent   = `${s.humidity?.toFixed(1)    ?? '--'}%`;
      document.getElementById('soil-val').textContent  = `${s.soil_moisture?.toFixed(1) ?? '--'}%`;
      document.getElementById('light-val').textContent = s.light_level ?? '--';
    }
  } catch (err) {
    console.error('fetchStatus error:', err);
  }
}

async function fetchLogs() {
  try {
    const res  = await fetch(`${API}/logs?limit=50`);
    const rows = await res.json();
    const tbody = document.getElementById('logs-body');

    if (!Array.isArray(rows) || rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:20px">אין רשומות עדיין</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map((r, i) => `
      <tr>
        <td>${rows.length - i}</td>
        <td>${modeLabel(r.mode)}</td>
        <td>${formatDate(r.started_at)}</td>
        <td>${r.ended_at ? formatDate(r.ended_at) : '<span style="color:var(--success)">פעיל</span>'}</td>
        <td>${r.duration_sec != null ? formatDuration(r.duration_sec) : '–'}</td>
        <td>${r.water_liters != null ? r.water_liters.toFixed(2) + ' ל\'' : '–'}</td>
        <td>${r.triggered_by === 'user' ? '👤 משתמש' : '🤖 מערכת'}</td>
      </tr>
    `).join('');
  } catch {}
}

async function fetchWater() {
  try {
    const res  = await fetch(`${API}/water`);
    const rows = await res.json();
    const tbody = document.getElementById('water-body');

    if (!Array.isArray(rows) || rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:20px">אין נתונים עדיין</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(r => `
      <tr>
        <td>${r.date}</td>
        <td>${r.total_liters?.toFixed(2) ?? '0'} ל'</td>
        <td>${formatDuration(r.total_duration_sec)}</td>
      </tr>
    `).join('');
  } catch {}
}

async function fetchSchedules() {
  try {
    const res  = await fetch(`${API}/schedules`);
    const rows = await res.json();
    const tbody = document.getElementById('schedules-body');

    if (!Array.isArray(rows) || rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:20px">אין לוחות זמנים</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(r => `
      <tr>
        <td>${r.time_of_day?.slice(0,5)}</td>
        <td>${formatDays(r.days_of_week)}</td>
        <td>${r.duration_min} דק'</td>
        <td>
          <label class="toggle">
            <input type="checkbox" ${r.active ? 'checked' : ''} onchange="toggleSchedule(${r.id}, this.checked)" />
            <span></span>
          </label>
        </td>
        <td>
          <button class="btn btn-danger" style="padding:4px 10px;font-size:.8rem" onclick="deleteSchedule(${r.id})">מחק</button>
        </td>
      </tr>
    `).join('');
  } catch {}
}

// ── Helpers ───────────────────────────────────────────────────
function modeLabel(mode) {
  const map = { weather: 'מזג אוויר', soil_moisture: 'לחות אדמה', manual: 'ידני', scheduled: 'מתוזמן' };
  return map[mode] || mode;
}

function formatDate(iso) {
  if (!iso) return '–';
  return new Date(iso).toLocaleString('he-IL');
}

function formatDuration(sec) {
  if (!sec && sec !== 0) return '–';
  if (sec === 0) return '0 שנ\'';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}ש' ${m}ד'`;
  if (m > 0) return `${m}ד' ${s}שנ'`;
  return `${s} שנ'`;
}

function formatDays(str) {
  if (!str) return '–';
  const map = { 1:'ב\'', 2:'ג\'', 3:'ד\'', 4:'ה\'', 5:'ו\'', 6:'ש\'', 7:'א\'' };
  return str.split(',').map(d => map[d.trim()] || d).join(' ');
}

// ── Toast notifications ───────────────────────────────────────
function showToast(message, type = 'success') {
  const existing = document.getElementById('toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.id = 'toast';
  toast.textContent = message;
  toast.style.cssText = `
    position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%);
    background: ${type === 'success' ? '#14532d' : '#450a0a'};
    color: ${type === 'success' ? '#4ade80' : '#f87171'};
    border: 1px solid ${type === 'success' ? '#4ade80' : '#f87171'};
    padding: 12px 24px; border-radius: 8px; font-weight: 600;
    z-index: 999; font-size: .9rem; direction: rtl;
    animation: fadeIn .2s ease;
  `;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}
