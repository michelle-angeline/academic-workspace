// Shared helpers for the API tests: a clean database before each test, and quick ways to
// insert test rows directly (so a test only goes through the API for the thing it is testing).
const pool = require('../db');
const { testDbName } = require('./testDb');

const TABLES = ['alert', 'subtask', 'task', 'reflection', 'workspace', 'alert_settings', 'user'];

// Saves custom early-alert rule settings for a user (merged over the defaults)
async function setAlertSettings(userId, { dueSoon = {}, stalled = {}, highPriority = {} } = {}) {
  const s = {
    dueSoon: { enabled: true, days: 3, ...dueSoon },
    stalled: { enabled: true, days: 7, ...stalled },
    highPriority: { enabled: true, ...highPriority },
  };
  await pool.query(
    `INSERT INTO alert_settings
       (user_id, due_soon_enabled, due_soon_days, inactive_enabled, inactive_days, high_priority_enabled)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, s.dueSoon.enabled, s.dueSoon.days, s.stalled.enabled, s.stalled.days, s.highPriority.enabled]
  );
}

// Empties every table (children first, so foreign keys are never violated).
// Uses DELETE, not TRUNCATE: TRUNCATE drops and recreates the table inside MariaDB, and dropping
// tables crashed the XAMPP MariaDB 10.4 server. Double-checks the connected database first.
async function resetDb() {
  const [[{ db }]] = await pool.query('SELECT DATABASE() AS db');
  if (db !== testDbName()) throw new Error(`resetDb() refused: connected to "${db}", not the test database`);

  for (const table of TABLES) await pool.query(`DELETE FROM \`${table}\``);
}

// "YYYY-MM-DD 00:00:00" for today + n days, in local time (the format MySQL DATETIME columns use)
function daysFromNow(n) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + n);
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} 00:00:00`;
}

let counter = 0;

async function createUser(fields = {}) {
  counter += 1;
  const user = { name: 'Test Student', email: `student${counter}@test.local`, password: 'not-a-real-hash', ...fields };
  const [r] = await pool.query('INSERT INTO `user` (name, email, password) VALUES (?, ?, ?)', [
    user.name,
    user.email,
    user.password,
  ]);
  return { user_id: r.insertId, ...user };
}

async function createWorkspace(userId, fields = {}) {
  const ws = { workspace_name: 'Test Workspace', description: null, deleted_at: null, ...fields };
  const [r] = await pool.query(
    'INSERT INTO workspace (workspace_name, description, user_id, deleted_at) VALUES (?, ?, ?, ?)',
    [ws.workspace_name, ws.description, userId, ws.deleted_at]
  );
  return { workspace_id: r.insertId, user_id: userId, ...ws };
}

// created_at defaults to now; pass an older one to simulate an inactive task
async function createTask(workspaceId, fields = {}) {
  const t = { title: 'Test Task', notes: null, deadline: null, priority: 'Medium', status: 'To Do', ...fields };
  const [r] = await pool.query(
    `INSERT INTO task (title, notes, deadline, priority, status, workspace_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, NOW()))`,
    [t.title, t.notes, t.deadline, t.priority, t.status, workspaceId, t.created_at || null]
  );
  return { task_id: r.insertId, workspace_id: workspaceId, ...t };
}

async function createSubtask(taskId, fields = {}) {
  const s = { title: 'Test Subtask', status: 'To Do', ...fields };
  const [r] = await pool.query('INSERT INTO subtask (title, status, task_id) VALUES (?, ?, ?)', [
    s.title,
    s.status,
    taskId,
  ]);
  return { subtask_id: r.insertId, task_id: taskId, ...s };
}

async function createAlert(taskId, fields = {}) {
  const a = { alert_type: 'Overdue', alert_message: 'Test alert', is_read: 0, ...fields };
  const [r] = await pool.query(
    'INSERT INTO alert (alert_type, alert_message, is_read, task_id, alert_time) VALUES (?, ?, ?, ?, COALESCE(?, NOW()))',
    [a.alert_type, a.alert_message, a.is_read, taskId, a.alert_time || null]
  );
  return { alert_id: r.insertId, task_id: taskId, ...a };
}

async function count(table, where = '1', params = []) {
  const [[{ n }]] = await pool.query(`SELECT COUNT(*) AS n FROM \`${table}\` WHERE ${where}`, params);
  return n;
}

module.exports = {
  pool,
  resetDb,
  daysFromNow,
  createUser,
  createWorkspace,
  createTask,
  createSubtask,
  createAlert,
  setAlertSettings,
  count,
};
