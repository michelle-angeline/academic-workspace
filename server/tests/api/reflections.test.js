// API tests for /api/reflections (server/routes/reflections.js): weekly reflections.
const request = require('supertest');
const app = require('../../app');
const { pool, resetDb, createUser } = require('../helpers');

let user;
beforeEach(async () => {
  await resetDb();
  user = await createUser();
});
afterAll(() => pool.end());

const create = (fields = {}) =>
  request(app)
    .post('/api/reflections')
    .send({ week_start: '2026-12-07', reflection_text: 'Good week', user_id: user.user_id, ...fields });

describe('/api/reflections', () => {
  test('API-R01 saves a reflection with trimmed text', async () => {
    const res = await create({ reflection_text: '  Finished the lit review.  ' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      reflection_id: expect.any(Number),
      week_start: '2026-12-07',
      reflection_text: 'Finished the lit review.',
      user_id: user.user_id,
    });
  });

  test('API-R02 missing fields return 400', async () => {
    const res = await request(app).post('/api/reflections').send({ user_id: user.user_id });
    expect(res.status).toBe(400);
    expect(res.body.fields).toEqual(['week_start', 'reflection_text']);
  });

  test('API-R03 text that is only spaces returns 400', async () => {
    expect((await create({ reflection_text: '   ' })).status).toBe(400);
  });

  test.each(['07-12-2026', '2026/12/07', 'last week'])('API-R04 week_start "%s" (not YYYY-MM-DD) returns 400', async (weekStart) => {
    expect((await create({ week_start: weekStart })).status).toBe(400);
  });

  test("API-R05 lists only the user's reflections, newest week first", async () => {
    await create({ week_start: '2026-11-23' });
    await create({ week_start: '2026-12-07' });
    await create({ week_start: '2026-11-30' });
    const other = await createUser();
    await create({ user_id: other.user_id });

    const res = await request(app).get(`/api/reflections?user_id=${user.user_id}`);
    expect(res.body.map((r) => r.week_start)).toEqual(['2026-12-07', '2026-11-30', '2026-11-23']);
  });

  test('API-R06 GET /:id returns the reflection, or 404', async () => {
    const { reflection_id } = (await create()).body;
    expect((await request(app).get(`/api/reflections/${reflection_id}`)).status).toBe(200);
    expect((await request(app).get('/api/reflections/999999')).status).toBe(404);
  });

  test('API-R07 PUT edits the text', async () => {
    const { reflection_id } = (await create()).body;
    const res = await request(app).put(`/api/reflections/${reflection_id}`).send({ reflection_text: ' Edited ' });
    expect(res.status).toBe(200);
    expect(res.body.reflection_text).toBe('Edited');
  });

  test('API-R08 PUT with blank text, nothing to update, or an unknown id is rejected', async () => {
    const { reflection_id } = (await create()).body;
    expect((await request(app).put(`/api/reflections/${reflection_id}`).send({ reflection_text: ' ' })).status).toBe(400);
    expect((await request(app).put(`/api/reflections/${reflection_id}`).send({})).status).toBe(400);
    expect((await request(app).put('/api/reflections/999999').send({ reflection_text: 'X' })).status).toBe(404);
  });

  test('API-R09 DELETE removes the reflection; deleting it again returns 404', async () => {
    const { reflection_id } = (await create()).body;
    expect((await request(app).delete(`/api/reflections/${reflection_id}`)).status).toBe(200);
    expect((await request(app).delete(`/api/reflections/${reflection_id}`)).status).toBe(404);
  });
});
