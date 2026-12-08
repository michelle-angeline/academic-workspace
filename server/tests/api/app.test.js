// API tests for behaviour shared by every endpoint (server/app.js).
const request = require('supertest');
const app = require('../../app');
const { pool } = require('../helpers');

afterAll(() => pool.end());

describe('app', () => {
  test('API-G01 GET /api/health reports the database as connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'connected' });
  });

  test('API-G02 an unknown endpoint returns 404 JSON', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Endpoint not found' });
  });

  test('API-G03 a malformed JSON body returns 400 instead of crashing', async () => {
    const res = await request(app).post('/api/tasks').set('Content-Type', 'application/json').send('{"title": ');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid JSON body' });
  });
});
