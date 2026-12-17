// Each user's early-alert rule settings (Settings page → "Early Alert Rules Configuration"),
// stored in the alert_settings table. A user without a row uses DEFAULT_SETTINGS.
// Rule 1 (Overdue) is always on and has no settings.
// Shape: { dueSoon: { enabled, days }, stalled: { enabled, days }, highPriority: { enabled } }
//   dueSoon      Rule 2: deadline within `days` days
//   stalled      Rule 3: no activity for `days` days or more
//   highPriority Rule 4: High priority still in To Do
const pool = require('./db');
const { DEFAULT_SETTINGS } = require('./alertRules');

// Allowed day ranges (same as the sliders on the Settings page)
const LIMITS = {
  dueSoon: { min: 1, max: 7 },
  stalled: { min: 3, max: 14 },
};

const fromRow = (row) => ({
  dueSoon: { enabled: Boolean(row.due_soon_enabled), days: row.due_soon_days },
  stalled: { enabled: Boolean(row.inactive_enabled), days: row.inactive_days },
  highPriority: { enabled: Boolean(row.high_priority_enabled) },
});

// -> { settings, saved } where saved is false when the user still uses the defaults
async function loadSettings(userId) {
  const [rows] = await pool.query('SELECT * FROM alert_settings WHERE user_id = ?', [userId]);
  return rows.length ? { settings: fromRow(rows[0]), saved: true } : { settings: DEFAULT_SETTINGS, saved: false };
}

// Checks a request body shaped like DEFAULT_SETTINGS. Returns { settings } or { error }.
function validateSettings(body) {
  const b = body || {};
  const isBool = (v) => typeof v === 'boolean';
  for (const rule of ['dueSoon', 'stalled', 'highPriority']) {
    if (!b[rule] || !isBool(b[rule].enabled)) return { error: `${rule}.enabled must be true or false` };
  }
  for (const [rule, { min, max }] of Object.entries(LIMITS)) {
    const days = b[rule].days;
    if (!Number.isInteger(days) || days < min || days > max) {
      return { error: `${rule}.days must be a whole number from ${min} to ${max}` };
    }
  }
  return {
    settings: {
      dueSoon: { enabled: b.dueSoon.enabled, days: b.dueSoon.days },
      stalled: { enabled: b.stalled.enabled, days: b.stalled.days },
      highPriority: { enabled: b.highPriority.enabled },
    },
  };
}

// Inserts or replaces the user's row
async function saveSettings(userId, s) {
  await pool.query(
    `INSERT INTO alert_settings
       (user_id, due_soon_enabled, due_soon_days, inactive_enabled, inactive_days, high_priority_enabled)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       due_soon_enabled = VALUES(due_soon_enabled), due_soon_days = VALUES(due_soon_days),
       inactive_enabled = VALUES(inactive_enabled), inactive_days = VALUES(inactive_days),
       high_priority_enabled = VALUES(high_priority_enabled)`,
    [userId, s.dueSoon.enabled, s.dueSoon.days, s.stalled.enabled, s.stalled.days, s.highPriority.enabled]
  );
}

module.exports = { DEFAULT_SETTINGS, LIMITS, loadSettings, validateSettings, saveSettings };
