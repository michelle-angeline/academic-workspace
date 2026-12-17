// API tests for /api/users (server/routes/users.js): registration, sign-in, profile and password.
const request = require('supertest');
const bcrypt = require('bcryptjs');
const app = require('../../app');
const { pool, resetDb, createUser, createWorkspace, count } = require('../helpers');

beforeEach(resetDb);
afterAll(() => pool.end());

// Registers a user through the API and returns the response body
async function register(fields = {}) {
  const res = await request(app)
    .post('/api/users')
    .send({ name: 'Ada Student', email: 'ada@test.local', password: 'Secret#123', ...fields });
  expect(res.status).toBe(201);
  return res.body;
}

describe('POST /api/users (register)', () => {
  test('API-U01 creates a user and never returns the password', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ name: 'Ada Student', email: 'ada@test.local', password: 'Secret#123' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ user_id: expect.any(Number), name: 'Ada Student', email: 'ada@test.local', profile_photo: null });
    expect(res.body).not.toHaveProperty('password');
  });

  test('API-U02 stores the password as a bcrypt hash, not plain text', async () => {
    const { user_id } = await register();
    const [[row]] = await pool.query('SELECT password FROM `user` WHERE user_id = ?', [user_id]);
    expect(row.password).not.toBe('Secret#123');
    expect(await bcrypt.compare('Secret#123', row.password)).toBe(true);
  });

  test('API-U03 missing fields return 400 listing them', async () => {
    const res = await request(app).post('/api/users').send({ name: 'Ada' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Missing fields', fields: ['email', 'password'] });
  });

  test('API-U04 an email that is already registered returns 409', async () => {
    await register();
    const res = await request(app)
      .post('/api/users')
      .send({ name: 'Someone Else', email: 'ada@test.local', password: 'Other#456' });
    expect(res.status).toBe(409);
  });
});

describe('POST /api/users/login', () => {
  test('API-U05 correct email and password sign in, without returning the password', async () => {
    const { user_id } = await register();
    const res = await request(app).post('/api/users/login').send({ email: 'ada@test.local', password: 'Secret#123' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user_id, name: 'Ada Student', email: 'ada@test.local', profile_photo: null });
  });

  test('API-U06 the email is matched case-insensitively and trimmed', async () => {
    await register();
    const res = await request(app).post('/api/users/login').send({ email: '  ADA@Test.Local ', password: 'Secret#123' });
    expect(res.status).toBe(200);
  });

  test('API-U07 a wrong password and an unknown email get the same 401 message', async () => {
    await register();
    const wrongPw = await request(app).post('/api/users/login').send({ email: 'ada@test.local', password: 'nope' });
    const unknown = await request(app).post('/api/users/login').send({ email: 'ghost@test.local', password: 'Secret#123' });
    expect(wrongPw.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrongPw.body).toEqual(unknown.body);
  });

  test('API-U08 missing email or password returns 400', async () => {
    const res = await request(app).post('/api/users/login').send({ email: 'ada@test.local' });
    expect(res.status).toBe(400);
    expect(res.body.fields).toEqual(['password']);
  });
});

describe('GET /api/users', () => {
  test('API-U09 GET /:id returns the public profile only', async () => {
    const user = await createUser({ name: 'Grace' });
    const res = await request(app).get(`/api/users/${user.user_id}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user_id: user.user_id, name: 'Grace', email: user.email, profile_photo: null });
  });

  test('API-U10 GET /:id for an unknown user returns 404', async () => {
    const res = await request(app).get('/api/users/999999');
    expect(res.status).toBe(404);
  });
});

describe('PUT /api/users/:id (update profile)', () => {
  test('API-U11 updates the name and normalises the email (trimmed, lowercase)', async () => {
    const user = await createUser();
    const res = await request(app).put(`/api/users/${user.user_id}`).send({ name: '  New Name ', email: ' NEW@Test.Local ' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'New Name', email: 'new@test.local' });
  });

  test('API-U12 a request with nothing to update returns 400', async () => {
    const user = await createUser();
    const res = await request(app).put(`/api/users/${user.user_id}`).send({ user_id: 5 });
    expect(res.status).toBe(400);
  });

  test('API-U13 updating an unknown user returns 404', async () => {
    const res = await request(app).put('/api/users/999999').send({ name: 'X' });
    expect(res.status).toBe(404);
  });
});

describe('PUT /api/users/:id/password', () => {
  test('API-U14 changes the password when the current one is correct', async () => {
    const { user_id } = await register();
    const res = await request(app)
      .put(`/api/users/${user_id}/password`)
      .send({ current_password: 'Secret#123', new_password: 'Brand#New99' });
    expect(res.status).toBe(200);

    const oldLogin = await request(app).post('/api/users/login').send({ email: 'ada@test.local', password: 'Secret#123' });
    const newLogin = await request(app).post('/api/users/login').send({ email: 'ada@test.local', password: 'Brand#New99' });
    expect(oldLogin.status).toBe(401);
    expect(newLogin.status).toBe(200);
  });

  test('API-U15 a wrong current password returns 401 and keeps the old password', async () => {
    const { user_id } = await register();
    const res = await request(app)
      .put(`/api/users/${user_id}/password`)
      .send({ current_password: 'wrong', new_password: 'Brand#New99' });
    expect(res.status).toBe(401);

    const login = await request(app).post('/api/users/login').send({ email: 'ada@test.local', password: 'Secret#123' });
    expect(login.status).toBe(200);
  });

  test.each([
    ['shorter than 8 characters', 'Ab#1'],
    ['without a symbol', 'abcdefgh123'],
  ])('API-U16 a new password %s is rejected with 400', async (_, newPassword) => {
    const { user_id } = await register();
    const res = await request(app)
      .put(`/api/users/${user_id}/password`)
      .send({ current_password: 'Secret#123', new_password: newPassword });
    expect(res.status).toBe(400);
  });
});

describe('profile photo', () => {
  test('API-U17 uploading without a file returns 400', async () => {
    const user = await createUser();
    const res = await request(app).post(`/api/users/${user.user_id}/photo`);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'No photo uploaded' });
  });

  test('API-U18 a file that is not an image is rejected with 400', async () => {
    const user = await createUser();
    const res = await request(app)
      .post(`/api/users/${user.user_id}/photo`)
      .attach('photo', Buffer.from('not an image'), { filename: 'notes.txt', contentType: 'text/plain' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Photo must be a JPG, PNG, WEBP or GIF image' });
  });

  test('API-U19 removing the photo of an unknown user returns 404', async () => {
    const res = await request(app).delete('/api/users/999999/photo');
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/users/:id', () => {
  test('API-U20 deletes the user together with their workspaces', async () => {
    const user = await createUser();
    await createWorkspace(user.user_id);
    const res = await request(app).delete(`/api/users/${user.user_id}`);
    expect(res.status).toBe(200);
    expect(await count('workspace', 'user_id = ?', [user.user_id])).toBe(0);
  });

  test('API-U21 deleting an unknown user returns 404', async () => {
    const res = await request(app).delete('/api/users/999999');
    expect(res.status).toBe(404);
  });
});

describe('/api/users/:id/alert-settings (Early Alert Rules on the Settings page)', () => {
  const custom = {
    dueSoon: { enabled: true, days: 5 },
    stalled: { enabled: false, days: 10 },
    highPriority: { enabled: false },
  };

  test('API-U22 a user who never saved settings gets the defaults, with saved: false', async () => {
    const user = await createUser();
    const res = await request(app).get(`/api/users/${user.user_id}/alert-settings`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      dueSoon: { enabled: true, days: 3 },
      stalled: { enabled: true, days: 7 },
      highPriority: { enabled: true },
      saved: false,
    });
  });

  test('API-U23 PUT saves the settings to the database; saving again replaces them', async () => {
    const user = await createUser();
    const put = await request(app).put(`/api/users/${user.user_id}/alert-settings`).send(custom);
    expect(put.status).toBe(200);
    expect(put.body).toEqual({ ...custom, saved: true });
    expect((await request(app).get(`/api/users/${user.user_id}/alert-settings`)).body).toEqual({ ...custom, saved: true });

    const again = { ...custom, dueSoon: { enabled: true, days: 2 } };
    await request(app).put(`/api/users/${user.user_id}/alert-settings`).send(again);
    expect((await request(app).get(`/api/users/${user.user_id}/alert-settings`)).body.dueSoon).toEqual({ enabled: true, days: 2 });
    expect(await count('alert_settings', 'user_id = ?', [user.user_id])).toBe(1);
  });

  test.each([
    ['due-soon days below 1', { ...custom, dueSoon: { enabled: true, days: 0 } }],
    ['due-soon days above 7', { ...custom, dueSoon: { enabled: true, days: 8 } }],
    ['inactive days below 3', { ...custom, stalled: { enabled: true, days: 2 } }],
    ['inactive days above 14', { ...custom, stalled: { enabled: true, days: 15 } }],
    ['days that are not whole numbers', { ...custom, stalled: { enabled: true, days: 7.5 } }],
    ['a missing rule', { dueSoon: custom.dueSoon, stalled: custom.stalled }],
    ['enabled that is not true/false', { ...custom, highPriority: { enabled: 'yes' } }],
  ])('API-U24 %s is rejected with 400', async (_, body) => {
    const user = await createUser();
    expect((await request(app).put(`/api/users/${user.user_id}/alert-settings`).send(body)).status).toBe(400);
    expect(await count('alert_settings', 'user_id = ?', [user.user_id])).toBe(0);
  });

  test('API-U25 an unknown user returns 404 for GET and PUT', async () => {
    expect((await request(app).get('/api/users/999999/alert-settings')).status).toBe(404);
    expect((await request(app).put('/api/users/999999/alert-settings').send(custom)).status).toBe(404);
  });

  test("API-U26 deleting a user also deletes their alert settings", async () => {
    const user = await createUser();
    await request(app).put(`/api/users/${user.user_id}/alert-settings`).send(custom);
    await request(app).delete(`/api/users/${user.user_id}`);
    expect(await count('alert_settings', 'user_id = ?', [user.user_id])).toBe(0);
  });
});
