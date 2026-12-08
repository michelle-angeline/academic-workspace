// API tests for /api/workspaces (server/routes/workspaces.js), including the Recycle Bin.
const request = require('supertest');
const app = require('../../app');
const { pool, resetDb, createUser, createWorkspace, createTask, count } = require('../helpers');

let user;
beforeEach(async () => {
  await resetDb();
  user = await createUser();
});
afterAll(() => pool.end());

const list = (userId, query = '') => request(app).get(`/api/workspaces?user_id=${userId}${query}`);

describe('POST /api/workspaces (create)', () => {
  test('API-W01 creates a workspace with a trimmed name; an empty description is stored as NULL', async () => {
    const res = await request(app)
      .post('/api/workspaces')
      .send({ workspace_name: '  Thesis  ', description: '   ', user_id: user.user_id });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ workspace_name: 'Thesis', description: null, user_id: user.user_id, deleted_at: null });
  });

  test('API-W02 missing name or user returns 400', async () => {
    const res = await request(app).post('/api/workspaces').send({ description: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.fields).toEqual(['workspace_name', 'user_id']);
  });

  test.each([
    ['only spaces', '   '],
    ['longer than 150 characters', 'x'.repeat(151)],
  ])('API-W03 a name that is %s is rejected with 400', async (_, name) => {
    const res = await request(app).post('/api/workspaces').send({ workspace_name: name, user_id: user.user_id });
    expect(res.status).toBe(400);
  });

  test('API-W04 a user that does not exist returns 400 (foreign key)', async () => {
    const res = await request(app).post('/api/workspaces').send({ workspace_name: 'X', user_id: 999999 });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/workspaces', () => {
  test("API-W05 lists only the user's active workspaces, oldest first", async () => {
    const a = await createWorkspace(user.user_id, { workspace_name: 'A' });
    const b = await createWorkspace(user.user_id, { workspace_name: 'B' });
    await createWorkspace(user.user_id, { workspace_name: 'Binned', deleted_at: '2026-12-01 10:00:00' });
    const other = await createUser();
    await createWorkspace(other.user_id, { workspace_name: 'Not mine' });

    const res = await list(user.user_id);
    expect(res.status).toBe(200);
    expect(res.body.map((w) => w.workspace_id)).toEqual([a.workspace_id, b.workspace_id]);
  });

  test('API-W06 GET /:id returns one workspace, or 404 if it does not exist', async () => {
    const ws = await createWorkspace(user.user_id, { workspace_name: 'Stats' });
    expect((await request(app).get(`/api/workspaces/${ws.workspace_id}`)).body.workspace_name).toBe('Stats');
    expect((await request(app).get('/api/workspaces/999999')).status).toBe(404);
  });
});

describe('PUT /api/workspaces/:id (update)', () => {
  test('API-W07 updates the name and description', async () => {
    const ws = await createWorkspace(user.user_id);
    const res = await request(app)
      .put(`/api/workspaces/${ws.workspace_id}`)
      .send({ workspace_name: 'Renamed', description: 'New text' });
    expect(res.status).toBe(200);
    const [[row]] = await pool.query('SELECT * FROM workspace WHERE workspace_id = ?', [ws.workspace_id]);
    expect(row).toMatchObject({ workspace_name: 'Renamed', description: 'New text' });
  });

  test('API-W08 nothing to update returns 400; an unknown workspace returns 404', async () => {
    const ws = await createWorkspace(user.user_id);
    expect((await request(app).put(`/api/workspaces/${ws.workspace_id}`).send({})).status).toBe(400);
    expect((await request(app).put('/api/workspaces/999999').send({ workspace_name: 'X' })).status).toBe(404);
  });
});

describe('Recycle Bin', () => {
  test('API-W09 DELETE moves the workspace to the bin and keeps its tasks', async () => {
    const ws = await createWorkspace(user.user_id, { workspace_name: 'Old course' });
    await createTask(ws.workspace_id);
    await createTask(ws.workspace_id);

    const res = await request(app).delete(`/api/workspaces/${ws.workspace_id}`);
    expect(res.status).toBe(200);

    expect((await list(user.user_id)).body).toEqual([]);
    const bin = (await list(user.user_id, '&deleted=1')).body;
    expect(bin).toHaveLength(1);
    expect(bin[0]).toMatchObject({ workspace_id: ws.workspace_id, task_count: 2, deleted_at: expect.any(String) });
    expect(await count('task', 'workspace_id = ?', [ws.workspace_id])).toBe(2);
  });

  test('API-W10 the bin lists the most recently deleted workspace first', async () => {
    const older = await createWorkspace(user.user_id, { deleted_at: '2026-11-01 09:00:00' });
    const newer = await createWorkspace(user.user_id, { deleted_at: '2026-12-01 09:00:00' });
    const bin = (await list(user.user_id, '&deleted=1')).body;
    expect(bin.map((w) => w.workspace_id)).toEqual([newer.workspace_id, older.workspace_id]);
  });

  test('API-W11 deleting a workspace that is already in the bin returns 404', async () => {
    const ws = await createWorkspace(user.user_id, { deleted_at: '2026-12-01 09:00:00' });
    expect((await request(app).delete(`/api/workspaces/${ws.workspace_id}`)).status).toBe(404);
  });

  test('API-W12 restore brings the workspace back to the active list', async () => {
    const ws = await createWorkspace(user.user_id, { deleted_at: '2026-12-01 09:00:00' });
    const res = await request(app).post(`/api/workspaces/${ws.workspace_id}/restore`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ workspace_id: ws.workspace_id, deleted_at: null });
    expect((await list(user.user_id)).body.map((w) => w.workspace_id)).toEqual([ws.workspace_id]);
  });

  test('API-W13 restoring a workspace that is not in the bin returns 404', async () => {
    const ws = await createWorkspace(user.user_id);
    expect((await request(app).post(`/api/workspaces/${ws.workspace_id}/restore`)).status).toBe(404);
  });

  test('API-W14 permanent delete is refused for an active workspace (it must be binned first)', async () => {
    const ws = await createWorkspace(user.user_id);
    const res = await request(app).delete(`/api/workspaces/${ws.workspace_id}?permanent=1`);
    expect(res.status).toBe(404);
    expect(await count('workspace', 'workspace_id = ?', [ws.workspace_id])).toBe(1);
  });

  test('API-W15 permanent delete of a binned workspace removes it and all its tasks', async () => {
    const ws = await createWorkspace(user.user_id, { deleted_at: '2026-12-01 09:00:00' });
    await createTask(ws.workspace_id);
    const res = await request(app).delete(`/api/workspaces/${ws.workspace_id}?permanent=1`);
    expect(res.status).toBe(200);
    expect(await count('workspace', 'workspace_id = ?', [ws.workspace_id])).toBe(0);
    expect(await count('task', 'workspace_id = ?', [ws.workspace_id])).toBe(0);
  });
});
