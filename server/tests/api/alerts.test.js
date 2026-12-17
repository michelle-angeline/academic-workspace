// API tests for /api/alerts (server/routes/alerts.js): the early-alert engine run against the database.
// Deadlines and creation dates are relative to the real today, because the route uses the current date.
const request = require('supertest');
const app = require('../../app');
const { pool, resetDb, daysFromNow, createUser, createWorkspace, createTask, createSubtask, createAlert, setAlertSettings, count } = require('../helpers');

let user;
let ws;
beforeEach(async () => {
  await resetDb();
  user = await createUser();
  ws = await createWorkspace(user.user_id, { workspace_name: 'Thesis' });
});
afterAll(() => pool.end());

const sync = (userId = user.user_id) => request(app).post('/api/alerts/sync').send({ user_id: userId });

describe('POST /api/alerts/sync (early-alert engine)', () => {
  test.each([{}, { user_id: 'abc' }, { user_id: 0 }])('API-A01 an invalid user_id (%o) returns 400', async (body) => {
    expect((await request(app).post('/api/alerts/sync').send(body)).status).toBe(400);
  });

  test('API-A02 creates one alert per matching rule, with the task and workspace attached', async () => {
    const overdue = await createTask(ws.workspace_id, { title: 'Late essay', status: 'In Progress', deadline: daysFromNow(-2) });
    const urgent = await createTask(ws.workspace_id, { title: 'Start proposal', priority: 'High' });
    await createTask(ws.workspace_id, { title: 'Healthy', status: 'In Progress', deadline: daysFromNow(10) });

    const res = await sync();
    expect(res.status).toBe(200);
    expect(res.body.map((a) => [a.task_id, a.alert_type, a.kind])).toEqual([
      [overdue.task_id, 'Overdue', 'overdue'],
      [urgent.task_id, 'High Priority', 'priority'],
    ]);
    expect(res.body[0]).toMatchObject({
      days: 2,
      workspace_name: 'Thesis',
      is_read: 0,
      alert_message: "Deadline passed 2 days ago and the task is still in 'In Progress'.",
      task: expect.objectContaining({ title: 'Late essay' }),
    });
  });

  test('API-A03 alerts are sorted by rule order: overdue, due soon, inactive, high priority', async () => {
    await createTask(ws.workspace_id, { priority: 'High' });
    await createTask(ws.workspace_id, { status: 'Review', created_at: daysFromNow(-9) });
    await createTask(ws.workspace_id, { deadline: daysFromNow(1) });
    await createTask(ws.workspace_id, { deadline: daysFromNow(-1) });
    expect((await sync()).body.map((a) => a.kind)).toEqual(['overdue', 'due', 'inactive', 'priority']);
  });

  test('API-A04 a Low priority To Do task idle for 7+ days gets an Inactive alert', async () => {
    await createTask(ws.workspace_id, { priority: 'Low', status: 'To Do', created_at: daysFromNow(-8) });
    expect((await sync()).body.map((a) => a.alert_type)).toEqual(['Inactive']);
  });

  test('API-A23 ticking a subtask counts as activity: the Inactive alert goes away', async () => {
    const task = await createTask(ws.workspace_id, { priority: 'Low', status: 'In Progress', created_at: daysFromNow(-8) });
    const sub = await createSubtask(task.task_id);
    expect((await sync()).body.map((a) => a.alert_type)).toEqual(['Inactive']);

    await request(app).patch(`/api/subtasks/${sub.subtask_id}/status`).send({ status: 'Done' });
    expect((await sync()).body).toEqual([]);
  });

  test('API-A25 a saved 5-day Due Soon window flags a task due in 4 days', async () => {
    const task = await createTask(ws.workspace_id, { deadline: daysFromNow(4) });
    expect((await sync()).body).toEqual([]); // default window is 3 days

    await request(app)
      .put(`/api/users/${user.user_id}/alert-settings`)
      .send({ dueSoon: { enabled: true, days: 5 }, stalled: { enabled: true, days: 7 }, highPriority: { enabled: true } });
    expect((await sync()).body.map((a) => [a.task_id, a.kind])).toEqual([[task.task_id, 'due']]);
  });

  test('API-A26 a saved inactivity threshold is used, and switching a rule off removes its alerts', async () => {
    const idle = await createTask(ws.workspace_id, { created_at: daysFromNow(-4) });
    const high = await createTask(ws.workspace_id, { priority: 'High', status: 'To Do' });
    expect((await sync()).body.map((a) => [a.task_id, a.kind])).toEqual([[high.task_id, 'priority']]);

    await setAlertSettings(user.user_id, { stalled: { days: 3 }, highPriority: { enabled: false } });
    expect((await sync()).body.map((a) => [a.task_id, a.kind])).toEqual([[idle.task_id, 'inactive']]);
  });

  test("API-A27 one user's settings don't change another user's alerts", async () => {
    const other = await createUser();
    const otherWs = await createWorkspace(other.user_id);
    await createTask(otherWs.workspace_id, { deadline: daysFromNow(4) });
    await setAlertSettings(user.user_id, { dueSoon: { days: 7 } });
    expect((await sync(other.user_id)).body).toEqual([]);
  });

  test('API-A24 adding a subtask or changing the status clears Inactive, but not Overdue', async () => {
    const idle = { priority: 'Low', status: 'To Do', created_at: daysFromNow(-10) };
    const a = await createTask(ws.workspace_id, idle);
    const b = await createTask(ws.workspace_id, { ...idle, deadline: daysFromNow(-2) });
    const kinds = async () => (await sync()).body.map((x) => [x.task_id, x.kind]);
    expect(await kinds()).toEqual([
      [b.task_id, 'overdue'],
      [a.task_id, 'inactive'],
      [b.task_id, 'inactive'],
    ]);

    await request(app).post('/api/subtasks').send({ title: 'Start', task_id: a.task_id });
    await request(app).patch(`/api/tasks/${b.task_id}/status`).send({ status: 'In Progress' });
    expect(await kinds()).toEqual([[b.task_id, 'overdue']]); // Overdue depends only on the deadline
  });

  test('API-A05 running sync twice does not create duplicate alerts', async () => {
    await createTask(ws.workspace_id, { deadline: daysFromNow(-1) });
    const first = await sync();
    const second = await sync();
    expect(second.body.map((a) => a.alert_id)).toEqual(first.body.map((a) => a.alert_id));
    expect(await count('alert')).toBe(1);
  });

  test('API-A06 two syncs at the same time still create each alert once', async () => {
    await createTask(ws.workspace_id, { deadline: daysFromNow(-1) });
    await createTask(ws.workspace_id, { priority: 'High' });
    await Promise.all([sync(), sync(), sync()]);
    expect(await count('alert')).toBe(2);
  });

  test('API-A07 an alert is removed once its rule no longer applies (task marked Done)', async () => {
    const task = await createTask(ws.workspace_id, { deadline: daysFromNow(-1) });
    await sync();
    await pool.query("UPDATE task SET status = 'Done' WHERE task_id = ?", [task.task_id]);
    expect((await sync()).body).toEqual([]);
    expect(await count('alert')).toBe(0);
  });

  test('API-A08 an alert keeps its read state across syncs', async () => {
    await createTask(ws.workspace_id, { deadline: daysFromNow(-1) });
    const [alert] = (await sync()).body;
    await request(app).patch(`/api/alerts/${alert.alert_id}/read`).send({ is_read: true });
    const [again] = (await sync()).body;
    expect(again).toMatchObject({ alert_id: alert.alert_id, is_read: 1 });
  });

  test('API-A09 the message is refreshed when the situation changes (more days overdue)', async () => {
    const task = await createTask(ws.workspace_id, { deadline: daysFromNow(-1) });
    const [before] = (await sync()).body;
    await pool.query('UPDATE task SET deadline = ? WHERE task_id = ?', [daysFromNow(-3), task.task_id]);
    const [after] = (await sync()).body;
    expect(after.alert_id).toBe(before.alert_id);
    expect(after.alert_message).toContain('3 days ago');
  });

  test('API-A10 tasks in a workspace in the Recycle Bin get no alerts, and come back on restore', async () => {
    await createTask(ws.workspace_id, { deadline: daysFromNow(-1) });
    expect((await sync()).body).toHaveLength(1);

    await request(app).delete(`/api/workspaces/${ws.workspace_id}`);
    expect((await sync()).body).toEqual([]);

    await request(app).post(`/api/workspaces/${ws.workspace_id}/restore`);
    expect((await sync()).body).toHaveLength(1);
  });

  test("API-A11 a user only gets alerts for their own tasks", async () => {
    const other = await createUser();
    const otherWs = await createWorkspace(other.user_id);
    await createTask(otherWs.workspace_id, { deadline: daysFromNow(-1) });
    expect((await sync()).body).toEqual([]);
    expect((await sync(other.user_id)).body).toHaveLength(1);
  });
});

describe('marking alerts as read', () => {
  test('API-A12 PATCH /:id/read marks one alert read (default) or unread', async () => {
    await createTask(ws.workspace_id, { deadline: daysFromNow(-1) });
    const [alert] = (await sync()).body;

    const read = await request(app).patch(`/api/alerts/${alert.alert_id}/read`).send({});
    expect(read.body).toEqual({ message: 'Alert updated', alert_id: alert.alert_id, is_read: 1 });
    const unread = await request(app).patch(`/api/alerts/${alert.alert_id}/read`).send({ is_read: false });
    expect(unread.body.is_read).toBe(0);
  });

  test('API-A13 marking an unknown alert returns 404', async () => {
    expect((await request(app).patch('/api/alerts/999999/read').send({})).status).toBe(404);
  });

  test("API-A14 read-all marks every unread alert of the user, and nobody else's", async () => {
    await createTask(ws.workspace_id, { deadline: daysFromNow(-1) });
    await createTask(ws.workspace_id, { priority: 'High' });
    const other = await createUser();
    const otherWs = await createWorkspace(other.user_id);
    await createTask(otherWs.workspace_id, { priority: 'High' });
    await sync();
    await sync(other.user_id);

    const res = await request(app).patch('/api/alerts/read-all').send({ user_id: user.user_id });
    expect(res.body).toEqual({ message: 'Alerts marked as read', updated: 2 });
    expect((await sync(other.user_id)).body[0].is_read).toBe(0);
  });

  test('API-A15 read-all without a valid user_id returns 400', async () => {
    expect((await request(app).patch('/api/alerts/read-all').send({})).status).toBe(400);
  });
});

describe('GET /api/alerts', () => {
  test('API-A16 returns alerts, newest first', async () => {
    const task = await createTask(ws.workspace_id);
    const older = await createAlert(task.task_id, { alert_time: '2026-12-01 08:00:00' });
    const newer = await createAlert(task.task_id, { alert_time: '2026-12-05 08:00:00' });
    const res = await request(app).get('/api/alerts');
    expect(res.status).toBe(200);
    expect(res.body.map((a) => a.alert_id)).toEqual([newer.alert_id, older.alert_id]);
  });

  test('API-A17 can be filtered by task_id and by is_read', async () => {
    const taskA = await createTask(ws.workspace_id);
    const taskB = await createTask(ws.workspace_id);
    const unreadA = await createAlert(taskA.task_id, { is_read: 0 });
    const readA = await createAlert(taskA.task_id, { is_read: 1 });
    await createAlert(taskB.task_id, { is_read: 0 });
    const ids = async (query) => (await request(app).get(`/api/alerts?${query}`)).body.map((a) => a.alert_id).sort();

    expect(await ids(`task_id=${taskA.task_id}`)).toEqual([unreadA.alert_id, readA.alert_id].sort());
    expect(await ids(`task_id=${taskA.task_id}&is_read=0`)).toEqual([unreadA.alert_id]);
    expect(await ids('is_read=1')).toEqual([readA.alert_id]);
  });
});

describe('GET /api/alerts/:id', () => {
  test('API-A18 returns one alert by ID, or 404', async () => {
    const task = await createTask(ws.workspace_id);
    const alert = await createAlert(task.task_id, { alert_message: 'Check this' });
    const res = await request(app).get(`/api/alerts/${alert.alert_id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ alert_id: alert.alert_id, alert_message: 'Check this', task_id: task.task_id });
    expect((await request(app).get('/api/alerts/999999')).status).toBe(404);
  });
});

describe('POST /api/alerts (create manually)', () => {
  test('API-A19 creates an alert record, unread by default', async () => {
    const task = await createTask(ws.workspace_id);
    const res = await request(app)
      .post('/api/alerts')
      .send({ alert_type: 'Inactive', alert_message: 'Manual alert', task_id: task.task_id });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      alert_id: expect.any(Number),
      alert_type: 'Inactive',
      alert_message: 'Manual alert',
      is_read: 0,
      task_id: task.task_id,
      alert_time: expect.any(String),
    });
  });

  test('API-A20 missing fields return 400', async () => {
    const res = await request(app).post('/api/alerts').send({ alert_type: 'Overdue' });
    expect(res.status).toBe(400);
    expect(res.body.fields).toEqual(['alert_message', 'task_id']);
  });

  test('API-A21 a task that does not exist returns 400 (foreign key)', async () => {
    const res = await request(app).post('/api/alerts').send({ alert_type: 'Overdue', alert_message: 'X', task_id: 999999 });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/alerts/:id', () => {
  test('API-A22 deletes an alert; deleting it again returns 404', async () => {
    const task = await createTask(ws.workspace_id);
    const alert = await createAlert(task.task_id);
    expect((await request(app).delete(`/api/alerts/${alert.alert_id}`)).status).toBe(200);
    expect(await count('alert', 'alert_id = ?', [alert.alert_id])).toBe(0);
    expect((await request(app).delete(`/api/alerts/${alert.alert_id}`)).status).toBe(404);
  });
});
