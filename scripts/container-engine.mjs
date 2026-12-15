import { spawnSync } from 'node:child_process';

/** First installed and running container engine (podman preferred), `CONTAINER_ENGINE` env wins. */
export function detectContainerEngine() {
  const candidates = process.env.CONTAINER_ENGINE ? [process.env.CONTAINER_ENGINE] : ['podman', 'docker'];
  const problems = [];
  for (const engine of candidates) {
    if (spawnSync(engine, ['--version'], { stdio: 'ignore' }).error) {
      problems.push(`${engine}: not installed`);
      continue;
    }
    if (spawnSync(engine, ['info'], { stdio: 'ignore' }).status !== 0) {
      const hint =
        engine === 'podman'
          ? 'on macOS / Windows run "podman machine init" once, then "podman machine start"'
          : 'start Docker Desktop or the docker daemon';
      problems.push(`${engine}: installed but not running (${hint})`);
      continue;
    }
    return { engine, problems };
  }
  return { engine: null, problems };
}
