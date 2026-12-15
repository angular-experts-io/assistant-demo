// Fake resource server for the demo: verifies Keycloak access tokens and explains the decision.
import { createServer } from 'node:http';
import { createRemoteJWKSet, decodeJwt, jwtVerify } from 'jose';

const PORT = 4448;
const ISSUER = 'http://localhost:4447/realms/demo';
const ALLOWED_ORIGINS = ['http://localhost:4444', 'http://localhost:4445'];
// web component flow: the assistant backend has to trust tokens issued to the host client
const ASSISTANT_TRUSTS_HOST_TOKENS = process.env.ASSISTANT_TRUSTS_HOST_TOKENS !== 'false';

const jwks = createRemoteJWKSet(new URL(`${ISSUER}/protocol/openid-connect/certs`));

const apis = {
  'GET /api/host/me': { audience: 'host-api', foreignAudiences: [] },
  'POST /api/assistant/chat': {
    audience: 'assistant-api',
    foreignAudiences: ASSISTANT_TRUSTS_HOST_TOKENS ? ['host-api'] : [],
  },
};

async function verify(request, api) {
  const header = request.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return { accepted: false, reason: 'No bearer token' };
  let unverified;
  try {
    unverified = decodeJwt(token);
  } catch {
    return { accepted: false, reason: 'Malformed token' };
  }
  const summary = {
    sub: unverified.sub,
    name: unverified.name,
    azp: unverified.azp,
    aud: unverified.aud,
    exp: unverified.exp,
  };
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: ISSUER });
    const audiences = [payload.aud].flat();
    if (audiences.includes(api.audience)) {
      return { ...summary, accepted: true, policy: 'own-audience', reason: `aud contains ${api.audience}` };
    }
    const foreign = api.foreignAudiences.find((audience) => audiences.includes(audience));
    if (foreign) {
      return {
        ...summary,
        accepted: true,
        policy: 'trusted-foreign-audience',
        reason: `aud ${foreign} (token of client ${payload.azp}) is explicitly trusted, couples this API to that client`,
      };
    }
    return { ...summary, accepted: false, reason: `aud ${audiences.join(', ')} does not contain ${api.audience}` };
  } catch (error) {
    return { ...summary, accepted: false, reason: `Signature / claims invalid: ${error.code ?? error.message}` };
  }
}

function readBody(request) {
  return new Promise((resolve) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
  });
}

createServer(async (request, response) => {
  const origin = request.headers.origin;
  if (ALLOWED_ORIGINS.includes(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    response.setHeader('Vary', 'Origin');
  }
  if (request.method === 'OPTIONS') return response.writeHead(204).end();

  const key = `${request.method} ${new URL(request.url, 'http://x').pathname}`;
  const api = apis[key];
  if (!api) return response.writeHead(404).end();

  const auth = await verify(request, api);
  const body = request.method === 'POST' ? await readBody(request) : {};
  console.log(
    `${new Date().toISOString()} ${key} origin=${origin ?? '-'} azp=${auth.azp ?? '-'} → ${auth.accepted ? 'accepted' : 'rejected'} (${auth.reason})`,
  );
  const payload = auth.accepted
    ? { auth, data: key.startsWith('GET /api/host') ? { greeting: `Hello ${auth.name}` } : { echo: body.message } }
    : { auth };
  response.writeHead(auth.accepted ? 200 : 401, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(payload));
}).listen(PORT, 'localhost', () => console.log(`demo backend on http://localhost:${PORT} (issuer ${ISSUER})`));
