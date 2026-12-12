const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const sourceDirs = [path.join(root, 'src')];
const scripts = [path.join(root, 'server.js')];

function collectJavaScript(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) collectJavaScript(fullPath);
    else if (entry.isFile() && entry.name.endsWith('.js')) scripts.push(fullPath);
  }
}

for (const directory of sourceDirs) collectJavaScript(directory);
for (const script of scripts) {
  const result = spawnSync(process.execPath, ['--check', script], { encoding: 'utf8' });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || result.stdout);
    process.exitCode = result.status || 1;
  }
}

const routes = require(path.join(root, 'src', 'app', 'router', 'module-routes'));
const routePaths = new Set();
for (const route of routes) {
  if (routePaths.has(route.path)) {
    console.error(`Duplicate module route: ${route.path}`);
    process.exitCode = 1;
  }
  routePaths.add(route.path);
  if (!route.file || !fs.existsSync(route.file)) {
    const location = route.file ? path.relative(root, route.file) : 'module manifest unavailable';
    console.error(`Missing page for ${route.path}: ${location}`);
    process.exitCode = 1;
  }
}

if (process.exitCode) process.exit();
console.log(`Static frontend build check passed (${scripts.length} JavaScript files).`);
