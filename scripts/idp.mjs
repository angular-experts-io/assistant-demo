// Keycloak identity provider in a throwaway container, all state is deleted when it stops.
// usage: node scripts/idp.mjs start|stop|clean
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { detectContainerEngine } from './container-engine.mjs';

const IMAGE = 'quay.io/keycloak/keycloak:26.4';
const CONTAINER = 'assistant-demo-keycloak';
const keycloakDir = fileURLToPath(new URL('../keycloak/', import.meta.url));

function requireEngine() {
  const { engine, problems } = detectContainerEngine();
  if (engine) return engine;
  console.error(`No usable container engine for Keycloak (podman or docker):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

// SELinux (Fedora, RHEL, ...) denies container access to bind mounts unless they are relabeled
function mountOptions() {
  const enforce = '/sys/fs/selinux/enforce';
  const selinux = process.platform === 'linux' && existsSync(enforce) && readFileSync(enforce, 'utf8').trim() === '1';
  return selinux ? 'ro,z' : 'ro';
}

function remove(engine) {
  spawnSync(engine, ['rm', '-f', CONTAINER], { stdio: 'ignore' });
}

function start() {
  const engine = requireEngine();
  remove(engine); // leftover from a crashed run
  const mount = mountOptions();
  // first run pulls the image (~450 MB)
  const child = spawn(
    engine,
    [
      'run', '--rm', '--name', CONTAINER, '-p', '127.0.0.1:4447:8080',
      '-e', 'KC_BOOTSTRAP_ADMIN_USERNAME=admin',
      '-e', 'KC_BOOTSTRAP_ADMIN_PASSWORD=admin',
      '-v', `${keycloakDir}import:/opt/keycloak/data/import:${mount}`,
      '-v', `${keycloakDir}themes/demo:/opt/keycloak/themes/demo:${mount}`,
      IMAGE,
      'start-dev', '--import-realm', '--hostname=http://localhost:4447',
    ],
    { stdio: 'inherit' },
  );
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    remove(engine);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  child.on('exit', (code) => process.exit(stopping ? 0 : (code ?? 1)));
}

const command = process.argv[2];
if (command === 'start') {
  start();
} else if (command === 'stop') {
  remove(requireEngine());
} else if (command === 'clean') {
  const engine = requireEngine();
  remove(engine);
  spawnSync(engine, ['rmi', '--force', IMAGE], { stdio: 'inherit' });
} else {
  console.error('usage: node scripts/idp.mjs start|stop|clean');
  process.exit(1);
}
