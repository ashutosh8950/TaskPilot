require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const failures = [];
const warnings = [];

function filePath(...parts) {
  return path.join(root, ...parts);
}

function assert(condition, message) {
  if (!condition) failures.push(message);
}

function warn(condition, message) {
  if (condition) warnings.push(message);
}

function readJson(name) {
  return JSON.parse(fs.readFileSync(filePath(name), 'utf8'));
}

function checkConfig() {
  try {
    require('../src/config');
  } catch (err) {
    failures.push(err.message);
  }
}

function checkPackage() {
  const pkg = readJson('package.json');
  readJson('package-lock.json');

  assert(pkg.scripts && pkg.scripts.start === 'node server.js', 'package.json must define start as "node server.js"');
  assert(pkg.scripts && pkg.scripts.preflight === 'node scripts/preflight.js', 'package.json must define the preflight script');
  assert(pkg.engines && pkg.engines.node, 'package.json should define a Node engine range');
}

function checkOpenApi() {
  try {
    const spec = readJson('docs/openapi.json');
    assert(typeof spec.openapi === 'string', 'docs/openapi.json must define an openapi version');
    assert(spec.paths && typeof spec.paths === 'object' && Object.keys(spec.paths).length > 0, 'docs/openapi.json must define non-empty paths');
  } catch (err) {
    failures.push(`docs/openapi.json must exist and contain valid JSON: ${err.message}`);
  }
}

function checkRenderYaml() {
  const renderYaml = fs.readFileSync(filePath('render.yaml'), 'utf8');

  assert(/type:\s*web/.test(renderYaml), 'render.yaml must define a web service');
  assert(/runtime:\s*node/.test(renderYaml), 'render.yaml must use the Node runtime');
  assert(/buildCommand:\s*npm ci && npm run preflight/.test(renderYaml), 'render.yaml should run npm ci and preflight during build');
  assert(/startCommand:\s*node server\.js/.test(renderYaml), 'render.yaml must start with node server.js');
  assert(/healthCheckPath:\s*\/api\/health/.test(renderYaml), 'render.yaml must health check /api/health');
  assert(/fromDatabase:[\s\S]*property:\s*connectionString/.test(renderYaml), 'render.yaml must wire DATABASE_URL from Render Postgres');
  assert(
    /key:\s*DB_REJECT_UNAUTHORIZED[\s\S]*?value:\s*["']?false["']?/.test(renderYaml),
    'render.yaml must allow Render internal Postgres certificates'
  );
}

function checkApplicationScript() {
  const html = fs.readFileSync(filePath('public', 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)]
    .filter(match => match[1].trim());

  assert(!scripts.length, 'public/index.html must not include inline application scripts');

  try {
    new Function(fs.readFileSync(filePath('public', 'js', 'app.js'), 'utf8'));
  } catch (err) {
    failures.push(`public/js/app.js is invalid: ${err.message}`);
  }
}

function checkStaticAssetWrappers() {
  const css = fs.readFileSync(filePath('public', 'css', 'app.css'), 'utf8');
  const js = fs.readFileSync(filePath('public', 'js', 'app.js'), 'utf8');
  const effects = fs.readFileSync(filePath('public', 'js', 'effects.js'), 'utf8');
  const html = fs.readFileSync(filePath('public', 'index.html'), 'utf8');

  assert(!/<style|<\/style/i.test(css), 'public/css/app.css must not contain HTML style wrapper tags');
  assert(!/<script|<\/script/i.test(js), 'public/js/app.js must not contain HTML script wrapper tags');
  assert(!/<script|<\/script|<style/i.test(effects), 'public/js/effects.js must not contain HTML wrapper tags');
  assert(/<script\b[^>]*src=["']\/js\/effects\.js["'][^>]*>/i.test(html), 'public/index.html must load /js/effects.js with a script src');
}

function discoverJsFiles(directory) {
  const absoluteDirectory = filePath(directory);
  return fs.readdirSync(absoluteDirectory, { withFileTypes: true }).flatMap(entry => {
    const relativePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return discoverJsFiles(relativePath);
    return entry.isFile() && path.extname(entry.name) === '.js' ? [relativePath] : [];
  });
}

function checkNodeSyntax() {
  const files = [...new Set([
    'server.js',
    'playwright.config.js',
    'scripts/preflight.js',
    ...discoverJsFiles('src'),
    ...discoverJsFiles('public/js'),
    ...discoverJsFiles('e2e'),
    ...discoverJsFiles('tests')
  ])].sort();

  for (const file of files) {
    const result = spawnSync(process.execPath, ['--check', file], {
      cwd: root,
      encoding: 'utf8'
    });

    if (result.status !== 0) {
      failures.push(`${file} failed syntax check:\n${result.stderr || result.stdout}`);
    }
  }
}

checkConfig();
checkPackage();
checkOpenApi();
checkRenderYaml();
checkApplicationScript();
checkStaticAssetWrappers();
checkNodeSyntax();

if (warnings.length) {
  console.warn('Preflight warnings:');
  for (const message of warnings) console.warn(`- ${message}`);
}

if (failures.length) {
  console.error('Preflight failed:');
  for (const message of failures) console.error(`- ${message}`);
  process.exit(1);
}

console.log('Preflight passed.');
