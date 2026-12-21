const test = require('node:test');
const assert = require('node:assert/strict');
const { app, request, installDatabaseHooks } = require('./helpers');

installDatabaseHooks();

test('health and unknown API responses carry request IDs', async () => {
  const health = await request(app).get('/api/health');
  const missing = await request(app).get('/api/nope');

  assert.match(health.headers['x-request-id'], /^[A-Za-z0-9._-]{8,64}$/);
  assert.equal(missing.status, 404);
  assert.match(missing.headers['x-request-id'], /^[A-Za-z0-9._-]{8,64}$/);
});

test('echoes a valid incoming request ID', async () => {
  const requestId = 'client.request_2026-12-21';
  const response = await request(app).get('/api/nope').set('X-Request-Id', requestId);

  assert.equal(response.headers['x-request-id'], requestId);
});

test('replaces short or whitespace-containing request IDs with UUIDs', async () => {
  for (const invalidId of ['short', 'not a valid id']) {
    const response = await request(app).get('/api/nope').set('X-Request-Id', invalidId);
    assert.match(response.headers['x-request-id'], /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.notEqual(response.headers['x-request-id'], invalidId);
  }
});

