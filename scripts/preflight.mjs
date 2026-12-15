// Checks everything `npm start` needs and explains how to fix what is missing.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

import { detectContainerEngine } from './container-engine.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const PORTS = { 4444: 'host', 4445: 'assistant', 4446: 'assistant-element', 4447: 'Keycloak', 4448: 'backend' };
const errors = [];

// same range as Angular 22 requires: ^22.22.3 || ^24.15.0 || >=26
const [major, minor] = process.versions.node.split('.').map(Number);
if (!((major === 22 && minor >= 22) || (major === 24 && minor >= 15) || major >= 26)) {
  errors.push(`Node ${process.versions.node} is not supported, use Node 24.15+ (see .nvmrc) or 22.22+`);
}

if (!existsSync(`${root}node_modules/.bin/ng`)) {
  errors.push('Dependencies are missing, run "npm install" first');
}

const { engine, problems } = detectContainerEngine();
if (!engine) errors.push(`Keycloak needs podman (or docker):\n      ${problems.join('\n      ')}`);

// a Keycloak container left over from a crashed run would block 4447, remove it unless the demo is running
if (engine && (await isFree(4444))) {
  spawnSync(engine, ['rm', '-f', 'assistant-demo-keycloak'], { stdio: 'ignore' });
}

const busy = [];
for (const [port, name] of Object.entries(PORTS)) {
  if (!(await isFree(Number(port)))) busy.push(`${port} (${name})`);
}
if (busy.length) {
  errors.push(`Ports already in use: ${busy.join(', ')}. Is the demo already running? Stop it first.`);
}

if (errors.length) {
  console.error(`\nCannot start the demo:\n\n${errors.map((error) => `  ✗ ${error}`).join('\n')}\n`);
  process.exit(1);
}
console.log(`Preflight ok: Node ${process.versions.node}, ${engine}, ports 4444-4448 free`);

function isFree(port) {
  return new Promise((resolve) => {
    const server = createServer()
      .once('error', () => resolve(false))
      .once('listening', () => server.close(() => resolve(true)))
      .listen(port);
  });
}
