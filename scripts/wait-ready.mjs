// Waits until every service responds, then prints where to go.
// Keeps running afterwards, because `concurrently -k` stops everything as soon as one process exits.
const services = [
  { name: 'Keycloak', url: 'http://localhost:4447/realms/demo/.well-known/openid-configuration' },
  { name: 'backend', url: 'http://localhost:4448/' },
  { name: 'host', url: 'http://localhost:4444/' },
  { name: 'assistant', url: 'http://localhost:4445/' },
  { name: 'assistant-element', url: 'http://localhost:4446/main.js' },
];
const started = Date.now();
const pending = new Set(services);
let lastReport = 0;

while (pending.size) {
  for (const service of [...pending]) {
    if (await responds(service.url)) pending.delete(service);
  }
  if (!pending.size) break;
  if (Date.now() - lastReport > 30_000 && Date.now() - started > 30_000) {
    lastReport = Date.now();
    console.log(`waiting for ${[...pending].map(({ name }) => name).join(', ')} (${elapsed()}s, first run pulls the Keycloak image)`);
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

console.log(`
  ✔ Everything is up after ${elapsed()}s

    Open      http://localhost:4444
    Sign in   anna / demo  (or ben / demo)
    Keycloak  http://localhost:4447/admin  (admin / admin)

    Ctrl+C stops everything
`);
setInterval(() => {}, 1 << 30);

function elapsed() {
  return Math.round((Date.now() - started) / 1000);
}

async function responds(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return response.status < 500;
  } catch {
    return false;
  }
}
