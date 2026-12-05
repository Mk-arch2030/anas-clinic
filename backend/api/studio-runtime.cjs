'use strict';
// Studio / Cloud Run adapter, isolated-copy addition. Importing opens no listener and no pool.
// Replaces the Termux loopback guards with: expected-database check, bootstrap-ledger check,
// trusted-origin + forwarded-proto checks. Never migrates or seeds at startup.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Fastify = require('fastify');
const { verifyStudioDatabase } = require('../persistence/studio-bootstrap.cjs');
const { composeSecuredPatients } = require('./secured-patient-composition');
const { clearRejectedSession } = require('./expired-session-cookie.cjs');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

function loadStudioConfig(env = process.env) {
  const need = name => { assert.ok(typeof env[name] === 'string' && env[name].length > 0, name + ' is required'); return env[name]; };
  need('DATABASE_URL');
  const expectedDatabase = need('VIP_EXPECTED_DATABASE');
  assert.match(expectedDatabase, /^[a-z][a-z0-9_]{2,62}$/);
  const trustedOrigin = need('VIP_TRUSTED_ORIGIN');
  const u = new URL(trustedOrigin);
  assert.ok(u.protocol === 'https:' && u.origin === trustedOrigin && !u.username && !u.password, 'Trusted origin must be a bare https origin');
  const port = Number(env.PORT ?? 8080);
  assert.ok(Number.isInteger(port) && port > 0 && port < 65536);
  // Local loopback TLS: the app terminates TLS itself on 127.0.0.1 when BOTH
  // VIP_LOCAL_TLS_KEY and VIP_LOCAL_TLS_CERT are set. Never set on Cloud Run.
  const tlsKey = env.VIP_LOCAL_TLS_KEY, tlsCert = env.VIP_LOCAL_TLS_CERT;
  assert.ok((tlsKey ? 1 : 0) === (tlsCert ? 1 : 0), 'Local TLS key and cert must be set together');
  const localTls = tlsKey ? { key: fs.readFileSync(tlsKey), cert: fs.readFileSync(tlsCert) } : null;
  if (localTls) assert.ok(u.hostname === 'localhost' || u.hostname === '127.0.0.1', 'Local TLS is loopback only');
  return { expectedDatabase, trustedOrigin, host: u.host, port, localTls, assetsDirectory: env.VIP_ASSETS_DIR ?? path.resolve(__dirname, '../../dist'), lockdown: env.VIP_LOCKDOWN === '1' };
}

function loadAssets(dir) {
  assert.ok(fs.statSync(dir).isDirectory(), 'Built assets directory required');
  const routes = new Map();
  (function walk(d, rel) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      assert.ok(!e.isSymbolicLink(), 'Symlink in assets');
      if (e.isDirectory()) walk(path.join(d, e.name), rel + e.name + '/');
      else { const t = TYPES[path.extname(e.name)]; assert.ok(t, 'Unexpected asset type: ' + e.name);
        const file = path.join(d, e.name);
        routes.set('/' + rel + e.name, { type: t, bytes: fs.readFileSync(file), file }); }
    }
  })(dir, '');
  assert.ok(routes.has('/index.html'), 'index.html required');
  routes.set('/', routes.get('/index.html'));
  return routes;
}

// The server stamps the one origin it trusts into index.html; the client enters connected mode only on an exact match.
function stampOrigin(routes, trustedOrigin) {
  const html = routes.get('/index.html').bytes.toString('utf8');
  assert.ok(!html.includes('vip-connected-origin'), 'index.html already stamped');
  assert.ok(html.includes('<head>'), 'index.html needs a <head>');
  const asset = { type: routes.get('/index.html').type, bytes: Buffer.from(html.replace('<head>', '<head><meta name="vip-connected-origin" content="' + trustedOrigin + '">'), 'utf8') };
  const out = new Map(routes); out.set('/index.html', asset); out.set('/', asset);
  return out;
}

// The built files are read from disk on every request. Reading them once at boot meant a rebuilt
// bundle stayed invisible until the process restarted, which cost a restart after every commit.
// Anything outside the assets directory, or of an unknown type, is refused.
function serveAsset(directory, url, trustedOrigin) {
  const name = url === '/' ? '/index.html' : String(url).split('?')[0].split('#')[0];
  const root = path.resolve(directory);
  const file = path.resolve(root, '.' + name);
  if (!file.startsWith(root + path.sep)) return null;
  const type = TYPES[path.extname(file)];
  if (!type) return null;
  let bytes;
  try { bytes = fs.readFileSync(file); } catch { return null; }
  if (type === 'text/html; charset=utf-8') {
    const html = bytes.toString('utf8');
    if (html.includes('<head>') && !html.includes('vip-connected-origin')) {
      bytes = Buffer.from(html.replace('<head>', '<head><meta name="vip-connected-origin" content="' + trustedOrigin + '">'), 'utf8');
    }
  }
  return { type, bytes };
}

const approved = new WeakSet();

// Emergency lockdown (VIP_LOCKDOWN=1): logins and every write stop with 503; reads for
// already-signed-in users keep working. A fixed-window per-source budget guards every route.
function createRateLimiter({ limit = 600, windowMs = 60000, maxBuckets = 10000 } = {}) {
  const buckets = new Map();
  return source => {
    const now = Date.now();
    if (buckets.size >= maxBuckets && !buckets.has(source)) {
      // Table full: drop expired windows. Never wipe live counters (forged sources could use that
      // to reset a real caller's budget). If still full, new sources share one overflow budget.
      for (const [k, v] of buckets) if (now >= v.reset) buckets.delete(k);
      if (buckets.size >= maxBuckets) source = '__overflow__';
    }
    let b = buckets.get(source);
    if (!b || now >= b.reset) { b = { count: 0, reset: now + windowMs }; buckets.set(source, b); }
    b.count++;
    return b.count <= limit ? 0 : Math.ceil((b.reset - now) / 1000);
  };
}

async function buildStudioRuntime({ pool, auth, config, assets } = {}) {
  assert.ok(pool && typeof pool.connect === 'function');
  assert.ok(auth && ['login', 'current', 'logout', 'withAuthorized'].every(k => typeof auth[k] === 'function'));
  assert.ok(config && config.trustedOrigin && config.host);
  const routes = stampOrigin(assets ?? loadAssets(config.assetsDirectory), config.trustedOrigin);
  const rateLimit = createRateLimiter(config.rateLimit);
  await verifyStudioDatabase(pool, { expectedDatabase: config.expectedDatabase });
  const app = Fastify({ ...(config.localTls ? { https: config.localTls } : {}), logger: false, trustProxy: false, bodyLimit: 4096, requestTimeout: 15000, connectionTimeout: 15000, keepAliveTimeout: 5000 });
  try {
    app.addHook('onRequest', async (request, reply) => {
      // Cloud Run terminates TLS and forwards plain HTTP with x-forwarded-proto.
      // With local TLS the connection itself is already https; otherwise require the proxy header.
      if (!config.localTls && request.headers['x-forwarded-proto'] !== 'https') return reply.code(403).send({ error: 'Protected transport required' });
      if (request.headers.host !== config.host) return reply.code(400).send({ error: 'Invalid request' });
      if (config.lockdown === true && request.method !== 'GET' && request.method !== 'HEAD') return reply.code(503).send({ error: 'Service locked down' });
      const retryAfter = rateLimit(clientSource(request));
      if (retryAfter > 0) { reply.header('Retry-After', String(retryAfter)); return reply.code(429).send({ error: 'Too many requests' }); }
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header('Cache-Control', 'no-store');
      reply.header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    });
    app.addHook('onSend', clearRejectedSession);
    await composeSecuredPatients(app, { auth, trustedOrigin: config.trustedOrigin, enableCaseCreate: true, enableClinicDay: true, enableDelegation: true, enableArrival: true, enableVisitStart: true, enableOperationalView: true, enableEncounterStart: true, enableConsultation: true });
    const directory = config.assetsDirectory;
    const send = (url, asset, reply) => {
      const fresh = directory ? serveAsset(directory, url, config.trustedOrigin) : null;
      const served = fresh ?? asset;
      return reply.type(served.type).send(served.bytes);
    };
    for (const [url, asset] of routes) app.get(url, async (_r, reply) => send(url, asset, reply));
    // A rebuilt bundle has new hashed filenames that were not in the boot-time route list.
    app.setNotFoundHandler((request, reply) => {
      if (request.method === 'GET' || request.method === 'HEAD') {
        const served = directory ? serveAsset(directory, request.url, config.trustedOrigin) : null;
        if (served) return reply.type(served.type).send(served.bytes);
      }
      return reply.code(404).send({ error: 'Not found' });
    });
    app.setErrorHandler((_e, _r, reply) => reply.code(503).send({ error: 'Service unavailable' }));
    await app.ready();
    approved.add(app);
    return app;
  } catch (error) { await app.close().catch(() => {}); throw error; }
}

async function listenStudioRuntime(app, config, token) {
  assert.equal(token, 'VIP_STUDIO_LISTEN');
  assert.ok(approved.has(app), 'Listener requires a successfully guarded app');
  approved.delete(app);
  return app.listen({ host: config.localTls ? '127.0.0.1' : '0.0.0.0', port: config.port });
}

const { clientSource } = require('./client-source.cjs');

module.exports = { loadStudioConfig, loadAssets, stampOrigin, serveAsset, buildStudioRuntime, listenStudioRuntime, createRateLimiter, clientSource };
