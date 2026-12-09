// API tests for /api/tasks (server/routes/tasks.js).
const request = require('supertest');
const app = require('../../app');
const { pool, resetDb, createUser, createWorkspace, createTask, createSubtask, createAlert, count } = require('../helpers');

let ws;
beforeEach(async () => {
  await resetDb();
  const user = await createUser();
  ws = await createWorkspace(user.user_id);
});
afterAll(() => pool.end());

describe('POST /api/tasks (create)', () => {
  test('API-T01 creates a task with a trimmed title and default Medium / To Do', async () => {
    const res = await request(app).post('/api/tasks').send({ title: '  Write essay  ', workspace_id: ws.workspace_id });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      task_id: expect.any(Number),
      title: 'Write essay',
      notes: null,
      deadline: null,
      priority: 'Medium',
      status: 'To Do',
      workspace_id: ws.workspace_id,
    });
  });

  test('API-T02 saves notes, deadline, priority and status when given', async () => {
    const res = await request(app).post('/api/tasks').send({
      title: 'Lab report',
      notes: 'Use template',
      deadline: '2026-12-20 23:59:00',
      priority: 'High',
      status: 'In Progress',
      workspace_id: ws.workspace_id,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      notes: 'Use template',
      deadline: '2026-12-20 23:59:00',
      priority: 'High',
      status: 'In Progress',
    });
  });

  test('API-T03 missing title or workspace returns 400', async () => {
    const res = await request(app).post('/api/tasks').send({});
    expect(res.status).toBe(400);
    expect(res.body.fields).toEqual(['title', 'workspace_id']);
  });

  test.each([
    ['only spaces', '   '],
    ['longer than 200 characters', 'x'.repeat(201)],
  ])('API-T04 a title that is %s is rejected with 400', async (_, title) => {
    const res = await request(app).post('/api/tasks').send({ title, workspace_id: ws.workspace_id });
    expect(res.status).toBe(400);
  });

  test.each([
    ['priority', { priority: 'Urgent' }],
    ['status', { status: 'Blocked' }],
  ])('API-T05 an invalid %s is rejected with 400', async (_, fields) => {
    const res = await request(app).post('/api/tasks').send({ title: 'X', workspace_id: ws.workspace_id, ...fields });
    expect(res.status).toBe(400);
  });

  test('API-T06 a workspace that does not exist returns 400 (foreign key)', async () => {
    const res = await request(app).post('/api/tasks').send({ title: 'X', workspace_id: 999999 });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/tasks (list)', () => {
  test('API-T07 lists a workspace\'s tasks, earliest deadline first and no-deadline tasks last', async () => {
    const none = await createTask(ws.workspace_id, { title: 'No deadline' });
    const late = await createTask(ws.workspace_id, { title: 'Late', deadline: '2026-12-30 00:00:00' });
    const soon = await createTask(ws.workspace_id, { title: 'Soon', deadline: '2026-12-10 00:00:00' });
    const otherWs = await createWorkspace(ws.user_id);
    await createTask(otherWs.workspace_id, { title: 'Elsewhere' });

    const res = await request(app).get(`/api/tasks?workspace_id=${ws.workspace_id}`);
    expect(res.status).toBe(200);
    expect(res.body.map((t) => t.task_id)).toEqual([soon.task_id, late.task_id, none.task_id]);
  });

  test('API-T08 filters by status, priority and search text', async () => {
    await createTask(ws.workspace_id, { title: 'Essay draft', status: 'In Progress', priority: 'High' });
    await createTask(ws.workspace_id, { title: 'Read chapter', notes: 'essay sources', status: 'To Do', priority: 'Low' });
    await createTask(ws.workspace_id, { title: 'Quiz', status: 'In Progress', priority: 'Low' });
    const titles = async (query) =>
      (await request(app).get(`/api/tasks?workspace_id=${ws.workspace_id}&${query}`)).body.map((t) => t.title).sort();

    expect(await titles('status=In%20Progress')).toEqual(['Essay draft', 'Quiz']);
    expect(await titles('priority=Low')).toEqual(['Quiz', 'Read chapter']);
    expect(await titles('search=essay')).toEqual(['Essay draft', 'Read chapter']); // title or notes
  });

  test('API-T09 GET /:id returns the task with its subtasks, or 404', async () => {
    const task = await createTask(ws.workspace_id);
    await createSubtask(task.task_id, { title: 'Step 1' });
    const res = await request(app).get(`/api/tasks/${task.task_id}`);
    expect(res.status).toBe(200);
    expect(res.body.subtasks.map((s) => s.title)).toEqual(['Step 1']);
    expect((await request(app).get('/api/tasks/999999')).status).toBe(404);
  });

  test('API-T18 the list includes subtask_total and subtask_done for each task', async () => {
    const task = await createTask(ws.workspace_id, { title: 'With steps' });
    const empty = await createTask(ws.workspace_id, { title: 'No steps' });
    await createSubtask(task.task_id, { status: 'Done' });
    await createSubtask(task.task_id, { status: 'Done' });
    await createSubtask(task.task_id, { status: 'To Do' });

    const res = await request(app).get(`/api/tasks?workspace_id=${ws.workspace_id}`);
    const byId = Object.fromEntries(res.body.map((t) => [t.task_id, t]));
    expect(byId[task.task_id]).toMatchObject({ subtask_total: 3, subtask_done: 2 });
    expect(byId[empty.task_id]).toMatchObject({ subtask_total: 0, subtask_done: 0 });
  });
});

describe('task updated_at (Rule 3 activity)', () => {
  test('API-T19 a new task has no updated_at; editing it sets updated_at', async () => {
    const task = await createTask(ws.workspace_id, { title: 'Old' });
    const [[before]] = await pool.query('SELECT updated_at FROM task WHERE task_id = ?', [task.task_id]);
    expect(before.updated_at).toBeNull();

    await request(app).patch(`/api/tasks/${task.task_id}/status`).send({ status: 'In Progress' });
    const [[after]] = await pool.query('SELECT updated_at FROM task WHERE task_id = ?', [task.task_id]);
    expect(after.updated_at).not.toBeNull();
  });
});

describe('PUT /api/tasks/:id (update)', () => {
  test('API-T10 changes only the fields that were sent', async () => {
    const task = await createTask(ws.workspace_id, { title: 'Old', priority: 'Low', notes: 'keep me' });
    const res = await request(app).put(`/api/tasks/${task.task_id}`).send({ title: 'New' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: 'New', priority: 'Low', notes: 'keep me' });
  });

  test('API-T11 empty notes and deadline clear those columns', async () => {
    const task = await createTask(ws.workspace_id, { notes: 'x', deadline: '2026-12-20 00:00:00' });
    const res = await request(app).put(`/api/tasks/${task.task_id}`).send({ notes: '  ', deadline: '' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ notes: null, deadline: null });
  });

  test('API-T12 invalid values, a blank title or an empty body return 400', async () => {
    const task = await createTask(ws.workspace_id);
    const put = (body) => request(app).put(`/api/tasks/${task.task_id}`).send(body);
    expect((await put({ status: 'Blocked' })).status).toBe(400);
    expect((await put({ priority: 'Urgent' })).status).toBe(400);
    expect((await put({ title: '  ' })).status).toBe(400);
    expect((await put({})).status).toBe(400);
  });

  test('API-T13 updating an unknown task returns 404', async () => {
    expect((await request(app).put('/api/tasks/999999').send({ title: 'X' })).status).toBe(404);
  });
});

describe('PATCH /api/tasks/:id/status (move on the board)', () => {
  test('API-T14 changes the status', async () => {
    const task = await createTask(ws.workspace_id);
    const res = await request(app).patch(`/api/tasks/${task.task_id}/status`).send({ status: 'Review' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'Task status updated', task_id: task.task_id, status: 'Review' });
  });

  test('API-T15 an invalid status returns 400; an unknown task returns 404', async () => {
    const task = await createTask(ws.workspace_id);
    expect((await request(app).patch(`/api/tasks/${task.task_id}/status`).send({ status: 'Nope' })).status).toBe(400);
    expect((await request(app).patch('/api/tasks/999999/status').send({ status: 'Done' })).status).toBe(404);
  });
});

describe('DELETE /api/tasks/:id', () => {
  test('API-T16 deletes the task and its dependent subtasks and alerts', async () => {
    const task = await createTask(ws.workspace_id);
    await createSubtask(task.task_id);
    await createAlert(task.task_id);
    const res = await request(app).delete(`/api/tasks/${task.task_id}`);
    expect(res.status).toBe(200);
    expect(await count('task', 'task_id = ?', [task.task_id])).toBe(0);
    expect(await count('subtask', 'task_id = ?', [task.task_id])).toBe(0);
    expect(await count('alert', 'task_id = ?', [task.task_id])).toBe(0);
  });

  test('API-T17 deleting an unknown task returns 404', async () => {
    expect((await request(app).delete('/api/tasks/999999')).status).toBe(404);
  });
});
