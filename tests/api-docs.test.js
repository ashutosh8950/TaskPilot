const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { app, request, installDatabaseHooks } = require('./helpers');

installDatabaseHooks();

const root = path.join(__dirname, '..');

test('serves the public OpenAPI document', async () => {
  const response = await request(app).get('/api/openapi.json');

  assert.equal(response.status, 200);
  assert.match(response.headers['content-type'], /application\/json/);
  assert.match(response.body.openapi, /^3\.0/);
  assert.ok(Object.keys(response.body.paths).length > 0);
});

test('serves public Swagger UI without inline scripts', async () => {
  const response = await request(app).get('/api/docs');

  assert.equal(response.status, 200);
  assert.match(response.headers['content-type'], /text\/html/);
  const scripts = [...response.text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0);
  for (const [, attributes, body] of scripts) {
    assert.equal(body.trim(), '');
    const source = attributes.match(/\bsrc=["']([^"']+)["']/i)?.[1];
    assert.ok(source && source.startsWith('/api/docs/'));
  }
  assert.match(response.text, /href="\/api\/docs\/assets\/swagger-ui\.css"/);
});

test('serves the Swagger UI bundle without authentication', async () => {
  const response = await request(app).get('/api/docs/assets/swagger-ui-bundle.js');

  assert.equal(response.status, 200);
  assert.match(response.headers['content-type'], /javascript/);
});

test('documented operations exactly match mounted routes and public server routes', () => {
  const serverSource = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  const routeDirectory = path.join(root, 'src', 'routes');
  const routeFiles = fs.readdirSync(routeDirectory).filter(file => file.endsWith('.js'));
  const imports = new Map();
  const importPattern = /const\s+(\w+)\s*=\s*require\(['"]\.\/src\/routes\/([^'"]+)['"]\)/g;
  for (const [, variable, moduleName] of serverSource.matchAll(importPattern)) {
    imports.set(variable, `${moduleName}.js`);
  }

  const mountPattern = /app\.use\(\s*['"]([^'"]+)['"]\s*,\s*(\w+)\s*\)/g;
  const routeMounts = [...serverSource.matchAll(mountPattern)]
    .map(([, prefix, variable]) => ({ prefix, file: imports.get(variable) }))
    .filter(mount => mount.file);
  const expectedOperations = new Set([
    'GET /api/health',
    'GET /api/openapi.json',
    'GET /api/docs',
    'GET /api/docs/init.js',
    'GET /api/docs/assets/swagger-ui-bundle.js',
    'GET /api/docs/assets/swagger-ui.css'
  ]);

  function normalizeRoute(route) {
    return route
      .replace(/:([A-Za-z0-9_]+)/g, '{$1}')
      .replace(/\/{2,}/g, '/')
      .replace(/\/$/, '') || '/';
  }

  for (const { prefix, file } of routeMounts) {
    assert.ok(routeFiles.includes(file), `Mounted route module ${file} exists`);
    const source = fs.readFileSync(path.join(routeDirectory, file), 'utf8');
    const routePattern = /router\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g;
    for (const [, method, routePath] of source.matchAll(routePattern)) {
      const joinedPath = `${prefix.replace(/\/$/, '')}/${routePath.replace(/^\//, '')}`;
      expectedOperations.add(`${method.toUpperCase()} ${normalizeRoute(joinedPath)}`);
    }
  }

  const spec = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'openapi.json'), 'utf8'));
  const documentedOperations = new Set();
  for (const [routePath, pathItem] of Object.entries(spec.paths)) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
      if (pathItem[method]) documentedOperations.add(`${method.toUpperCase()} ${routePath}`);
    }
  }

  assert.deepEqual([...documentedOperations].sort(), [...expectedOperations].sort());
});