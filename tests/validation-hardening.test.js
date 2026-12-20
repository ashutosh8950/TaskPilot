const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  app,
  installDatabaseHooks,
  loginUser,
  registerUser,
  request
} = require('./helpers');

let adminToken;
let memberId;
let projectId;

function withToken(token) {
  return { Authorization: `Bearer ${token}` };
}

installDatabaseHooks(async () => {
  const admin = await registerUser({
    name: 'Validation Admin',
    email: 'validation-admin@example.test',
    password: 'admin-password'
  });
  const member = await registerUser({
    name: 'Validation Member',
    email: 'validation-member@example.test',
    password: 'member-password'
  });
  adminToken = admin.body.token;
  memberId = member.body.user.id;

  const project = await request(app)
    .post('/api/projects')
    .set(withToken(adminToken))
    .send({ name: 'Validation Project' });
  projectId = project.body.id;
});

test('impossible project and task dates are rejected', async () => {
  const project = await request(app)
    .post('/api/projects')
    .set(withToken(adminToken))
    .send({ name: 'Impossible Project Date', due: '2026-02-31' });
  const task = await request(app)
    .post('/api/tasks')
    .set(withToken(adminToken))
    .send({ title: 'Impossible Task Date', projectId, due: '2026-02-31' });

  assert.equal(project.status, 400);
  assert.equal(project.body.error, 'Due date must use YYYY-MM-DD format');
  assert.equal(task.status, 400);
  assert.equal(task.body.error, 'Due date must use YYYY-MM-DD format');
});

test('invalid member roles are rejected', async () => {
  const response = await request(app)
    .put(`/api/members/${memberId}/role`)
    .set(withToken(adminToken))
    .send({ role: 'owner' });

  assert.equal(response.status, 400);
  assert.equal(response.body.error, 'Invalid role. Must be admin or member');
});

test('task and project searches reject values longer than 100 characters', async () => {
  const q = 'x'.repeat(101);
  const taskSearch = await request(app)
    .get(`/api/tasks?q=${q}`)
    .set(withToken(adminToken));
  const projectSearch = await request(app)
    .get(`/api/projects?q=${q}`)
    .set(withToken(adminToken));

  assert.equal(taskSearch.status, 400);
  assert.equal(taskSearch.body.error, 'q must be 100 characters or fewer');
  assert.equal(projectSearch.status, 400);
  assert.equal(projectSearch.body.error, 'q must be 100 characters or fewer');
});

test('login rejects a 73-character password with the wrong-credential response', async () => {
  const response = await loginUser('validation-admin@example.test', 'x'.repeat(73));

  assert.equal(response.status, 401);
  assert.equal(response.body.error, 'Invalid email or password');
});
