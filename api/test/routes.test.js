import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app.js';

process.env.JWT_SECRET = 'test-secret-that-is-more-than-32-characters-long';

function authorizedApp(query) {
  const calls = [];
  const db = {
    async query(sql, params) {
      calls.push({ sql, params: [...params] });
      return query(sql, params);
    },
  };
  const token = jwt.sign({ name: 'Asha Rao', email: 'asha@example.test' }, process.env.JWT_SECRET, { subject: '17' });
  return { app: createApp({ db }), calls, auth: { Authorization: `Bearer ${token}` } };
}

test('GET /readings scopes both count and results to the signed-in user', async () => {
  const fixture = authorizedApp(async (sql) => sql.includes('COUNT(*)')
    ? { rows: [{ total: 1 }] }
    : { rows: [{ id: '8', date: '2026-11-29', slot: 'morning', value: 108 }] });

  const response = await request(fixture.app)
    .get('/api/readings?from=2026-11-01&to=2026-11-29&page=1&limit=20')
    .set(fixture.auth);

  assert.equal(response.status, 200);
  assert.equal(response.body.pagination.total, 1);
  assert.equal(fixture.calls.length, 2);
  for (const call of fixture.calls) {
    assert.match(call.sql, /user_id = \$1/);
    assert.equal(call.params[0], '17');
  }
  assert.deepEqual(fixture.calls[0].params, ['17', '2026-11-01', '2026-11-29']);
  assert.deepEqual(fixture.calls[1].params, ['17', '2026-11-01', '2026-11-29', 20, 0]);
});

test('registration stores a bcrypt hash and returns an authenticated user', async () => {
  let insertedValues;
  const app = createApp({ db: { async query(sql, params) {
    assert.match(sql, /INSERT INTO users/);
    insertedValues = params;
    return { rows: [{ id: '18', name: params[0], email: params[1] }] };
  } } });

  const response = await request(app).post('/api/auth/register').send({
    name: 'Asha Rao', email: 'ASHA@example.test', password: 'private-pass-22',
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.user.email, 'asha@example.test');
  assert.equal(await bcrypt.compare('private-pass-22', insertedValues[2]), true);
  assert.notEqual(insertedValues[2], 'private-pass-22');
});

test('login checks the stored bcrypt hash and issues a token', async () => {
  const passwordHash = await bcrypt.hash('private-pass-22', 4);
  const app = createApp({ db: { async query(_sql, params) {
    assert.deepEqual(params, ['asha@example.test']);
    return { rows: [{ id: '18', name: 'Asha Rao', email: 'asha@example.test', password_hash: passwordHash }] };
  } } });
  const response = await request(app).post('/api/auth/login').send({ email: 'ASHA@example.test', password: 'private-pass-22' });

  assert.equal(response.status, 200);
  assert.equal(response.body.user.id, '18');
  assert.ok(response.body.token);
});

test('POST /readings turns a database slot collision into a clear message', async () => {
  const fixture = authorizedApp(async (sql) => {
    if (sql.includes('COUNT(*)')) return { rows: [{ total: 1 }] };
    throw Object.assign(new Error('unique violation'), { code: '23505' });
  });
  const response = await request(fixture.app)
    .post('/api/readings')
    .set(fixture.auth)
    .send({ date: '2026-11-29', slot: 'after_lunch', value: 115 });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.message, 'You already have an After lunch reading for this date.');
});

test('POST /readings rejects bad values before touching the database', async () => {
  const fixture = authorizedApp(async () => { throw new Error('Database should not be called'); });
  const response = await request(fixture.app)
    .post('/api/readings')
    .set(fixture.auth)
    .send({ date: '2026-11-29', slot: 'morning', value: 700 });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.message, 'Value must be between 40 and 600 mg/dl.');
  assert.equal(fixture.calls.length, 0);
});

test('POST /readings reports the four-reading daily limit', async () => {
  const fixture = authorizedApp(async () => ({ rows: [{ total: 4 }] }));
  const response = await request(fixture.app)
    .post('/api/readings')
    .set(fixture.auth)
    .send({ date: '2026-11-29', slot: 'morning', value: 110 });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.message, 'You can add only 4 readings per day.');
  assert.equal(fixture.calls.length, 1);
});

test('DELETE /readings/:id does not remove a record owned by another user', async () => {
  const fixture = authorizedApp(async (_sql, params) => {
    assert.deepEqual(params, [91, '17']);
    return { rows: [] };
  });
  const response = await request(fixture.app).delete('/api/readings/91').set(fixture.auth);

  assert.equal(response.status, 404);
  assert.equal(response.body.error.message, 'Reading not found.');
});

test('reading routes require a valid login token', async () => {
  const fixture = authorizedApp(async () => ({ rows: [] }));
  const response = await request(fixture.app).get('/api/readings');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
  assert.equal(fixture.calls.length, 0);
});

test('reports use the full previous calendar month, including a year boundary', async () => {
  const fixture = authorizedApp(async (sql) => {
    if (sql.includes('reading_date = $2')) {
      return { rows: [{ id: '8', date: '2026-01-15', slot: 'morning', value: 120 }] };
    }
    return { rows: [{ value: 100 }, { value: 120 }] };
  });
  const response = await request(fixture.app).get('/api/reports?date=2026-01-15').set(fixture.auth);

  assert.equal(response.status, 200);
  assert.equal(response.body.reports.daily.average, 120);
  assert.equal(response.body.reports.previousMonth.from, '2025-12-01');
  assert.equal(response.body.reports.previousMonth.to, '2025-12-31');
  assert.equal(response.body.reports.previousMonth.count, 2);
});
