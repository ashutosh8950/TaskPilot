process.env.TZ = 'Asia/Kolkata';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  app,
  installDatabaseHooks,
  registerUser,
  request
} = require('./helpers');
const db = require('../src/db');

let adminToken;
let adminId;
let memberId;
let projectId;
let taskId;

function withToken(token) {
  return { Authorization: `Bearer ${token}` };
}

installDatabaseHooks(async () => {
  const admin = await registerUser({ name: 'Timezone Admin', email: 'timezone-admin@example.test', password: 'admin-password' });
  const member = await registerUser({ name: 'Timezone Member', email: 'timezone-member@example.test', password: 'member-password' });
  adminToken = admin.body.token;
  adminId = admin.body.user.id;
  memberId = member.body.user.id;

  const overdueProject = await db.query(
    `INSERT INTO projects (name, due_date, created_by)
     VALUES ($1, $2, $3) RETURNING id`,
    ['Overdue Project', '2020-01-01', adminId]
  );
  await db.query(
    `INSERT INTO tasks (title, project_id, assignee_id, priority, status, due_date, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    ['Overdue Task', overdueProject.rows[0].id, memberId, 'high', 'todo', '2020-01-01', adminId]
  );
});

test('DATE responses stay exact in Asia/Kolkata across project, task, export, and dashboard paths', async () => {
  const projectPost = await request(app)
    .post('/api/projects')
    .set(withToken(adminToken))
    .send({ name: 'Timezone Project', due: '2026-12-31' });
  assert.equal(projectPost.status, 201);
  assert.equal(projectPost.body.due_date, '2026-12-31');
  projectId = projectPost.body.id;

  const projectGet = await request(app)
    .get(`/api/projects/${projectId}`)
    .set(withToken(adminToken));
  assert.equal(projectGet.status, 200);
  assert.equal(projectGet.body.due_date, '2026-12-31');

  const projectPut = await request(app)
    .put(`/api/projects/${projectId}`)
    .set(withToken(adminToken))
    .send({ name: 'Timezone Project Updated', due: '2027-01-02' });
  assert.equal(projectPut.status, 200);
  assert.equal(projectPut.body.due_date, '2027-01-02');

  const projectList = await request(app)
    .get('/api/projects')
    .set(withToken(adminToken));
  assert.equal(projectList.status, 200);
  assert.equal(projectList.body.find(project => project.id === projectId).due_date, '2027-01-02');

  const taskPost = await request(app)
    .post('/api/tasks')
    .set(withToken(adminToken))
    .send({
      title: 'Timezone Task',
      projectId,
      assigneeId: memberId,
      due: '2026-12-30'
    });
  assert.equal(taskPost.status, 201);
  assert.equal(taskPost.body.due_date, '2026-12-30');
  taskId = taskPost.body.id;

  const taskGet = await request(app)
    .get(`/api/tasks/${taskId}`)
    .set(withToken(adminToken));
  assert.equal(taskGet.status, 200);
  assert.equal(taskGet.body.due_date, '2026-12-30');

  const taskPut = await request(app)
    .put(`/api/tasks/${taskId}`)
    .set(withToken(adminToken))
    .send({ title: 'Timezone Task Updated', due: '2027-01-03' });
  assert.equal(taskPut.status, 200);
  assert.equal(taskPut.body.due_date, '2027-01-03');

  const taskList = await request(app)
    .get(`/api/tasks?projectId=${projectId}`)
    .set(withToken(adminToken));
  assert.equal(taskList.status, 200);
  assert.equal(taskList.body.find(task => task.id === taskId).due_date, '2027-01-03');

  const exportResponse = await request(app)
    .get('/api/admin/export')
    .set(withToken(adminToken));
  assert.equal(exportResponse.status, 200);
  assert.equal(
    exportResponse.body.projects.find(project => project.id === projectId).due_date,
    '2027-01-02'
  );
  assert.equal(
    exportResponse.body.tasks.find(task => task.id === taskId).due_date,
    '2027-01-03'
  );

  const dashboard = await request(app)
    .get('/api/dashboard/summary')
    .set(withToken(adminToken));
  assert.equal(dashboard.status, 200);
  assert.equal(
    dashboard.body.overdue_tasks.find(task => task.title === 'Overdue Task').due_date,
    '2020-01-01'
  );
});
