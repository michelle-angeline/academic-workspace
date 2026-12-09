// API tests for /api/subtasks (server/routes/subtasks.js).
const request = require('supertest');
const app = require('../../app');
const { pool, resetDb, createUser, createWorkspace, createTask, createSubtask } = require('../helpers');

let task;
beforeEach(async () => {
  await resetDb();
  const user = await createUser();
  const ws = await createWorkspace(user.user_id);
  task = await createTask(ws.workspace_id);
});
afterAll(() => pool.end());

describe('/api/subtasks', () => {
  test('API-S01 creates a subtask with default status To Do', async () => {
    const res = await request(app).post('/api/subtasks').send({ title: 'Outline', task_id: task.task_id });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ subtask_id: expect.any(Number), title: 'Outline', status: 'To Do', task_id: task.task_id });
  });

  test('API-S02 missing fields or an invalid status return 400', async () => {
    expect((await request(app).post('/api/subtasks').send({ title: 'X' })).status).toBe(400);
    const bad = await request(app).post('/api/subtasks').send({ title: 'X', task_id: task.task_id, status: 'Nope' });
    expect(bad.status).toBe(400);
  });

  test('API-S03 a task that does not exist returns 400 (foreign key)', async () => {
    expect((await request(app).post('/api/subtasks').send({ title: 'X', task_id: 999999 })).status).toBe(400);
  });

  test("API-S04 lists only the given task's subtasks", async () => {
    const otherTask = await createTask(task.workspace_id);
    await createSubtask(task.task_id, { title: 'Mine' });
    await createSubtask(otherTask.task_id, { title: 'Not mine' });
    const res = await request(app).get(`/api/subtasks?task_id=${task.task_id}`);
    expect(res.body.map((s) => s.title)).toEqual(['Mine']);
  });

  test('API-S05 GET /:id returns the subtask, or 404', async () => {
    const sub = await createSubtask(task.task_id, { title: 'Find sources' });
    expect((await request(app).get(`/api/subtasks/${sub.subtask_id}`)).body.title).toBe('Find sources');
    expect((await request(app).get('/api/subtasks/999999')).status).toBe(404);
  });

  test('API-S06 PUT updates the title and status', async () => {
    const sub = await createSubtask(task.task_id);
    const res = await request(app).put(`/api/subtasks/${sub.subtask_id}`).send({ title: 'Renamed', status: 'Done' });
    expect(res.status).toBe(200);
    const [[row]] = await pool.query('SELECT * FROM subtask WHERE subtask_id = ?', [sub.subtask_id]);
    expect(row).toMatchObject({ title: 'Renamed', status: 'Done' });
  });

  test('API-S07 PUT with an invalid status, nothing to update, or an unknown id is rejected', async () => {
    const sub = await createSubtask(task.task_id);
    expect((await request(app).put(`/api/subtasks/${sub.subtask_id}`).send({ status: 'Nope' })).status).toBe(400);
    expect((await request(app).put(`/api/subtasks/${sub.subtask_id}`).send({})).status).toBe(400);
    expect((await request(app).put('/api/subtasks/999999').send({ title: 'X' })).status).toBe(404);
  });

  test('API-S08 PATCH /:id/status changes the status; invalid → 400, unknown → 404', async () => {
    const sub = await createSubtask(task.task_id);
    const ok = await request(app).patch(`/api/subtasks/${sub.subtask_id}/status`).send({ status: 'In Progress' });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('In Progress');
    expect((await request(app).patch(`/api/subtasks/${sub.subtask_id}/status`).send({ status: 'Nope' })).status).toBe(400);
    expect((await request(app).patch('/api/subtasks/999999/status').send({ status: 'Done' })).status).toBe(404);
  });

  test('API-S09 DELETE removes the subtask; deleting it again returns 404', async () => {
    const sub = await createSubtask(task.task_id);
    expect((await request(app).delete(`/api/subtasks/${sub.subtask_id}`)).status).toBe(200);
    expect((await request(app).delete(`/api/subtasks/${sub.subtask_id}`)).status).toBe(404);
  });

  // Rule 3 (inactivity): any subtask change counts as activity on its task
  test.each([
    ['adding', () => request(app).post('/api/subtasks').send({ title: 'New', task_id: task.task_id })],
    ['renaming', (sub) => request(app).put(`/api/subtasks/${sub.subtask_id}`).send({ title: 'Renamed' })],
    ['ticking', (sub) => request(app).patch(`/api/subtasks/${sub.subtask_id}/status`).send({ status: 'Done' })],
    ['deleting', (sub) => request(app).delete(`/api/subtasks/${sub.subtask_id}`)],
  ])('API-S10 %s a subtask sets its task\'s updated_at to now', async (_, act) => {
    const sub = await createSubtask(task.task_id);
    await pool.query('UPDATE task SET updated_at = NULL WHERE task_id = ?', [task.task_id]);

    expect((await act(sub)).status).toBeLessThan(300);
    const [[row]] = await pool.query(
      'SELECT TIMESTAMPDIFF(SECOND, updated_at, NOW()) AS age FROM task WHERE task_id = ?',
      [task.task_id]
    );
    expect(row.age).not.toBeNull();
    expect(Number(row.age)).toBeLessThan(5);
  });

  test("API-S11 a subtask change leaves other tasks' updated_at alone", async () => {
    const other = await createTask(task.workspace_id);
    const sub = await createSubtask(task.task_id);
    await request(app).patch(`/api/subtasks/${sub.subtask_id}/status`).send({ status: 'Done' });
    const [[row]] = await pool.query('SELECT updated_at FROM task WHERE task_id = ?', [other.task_id]);
    expect(row.updated_at).toBeNull();
  });
});
