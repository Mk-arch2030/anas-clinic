'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const B = require('../persistence/studio-bootstrap.cjs');
const R = require('./studio-runtime.cjs');
const DB = 'vip_studio_clinic';
const ORIGIN = 'https://anas-clinic-test.example.run.app';
const plan = B.FILES.map(name => ({ name, sql: '-- ' + name + (name.includes('migrations') ? '\nBEGIN;\nSELECT 1;\nCOMMIT;' : '\nSELECT 1;'), sha: name.length + ':' + name }));

function fakeDb({ database = DB, version = 180001, ledger = [] } = {}) {
  const log = []; const rows = new Map(ledger.map(r => [r.name, r.sha256]));
  const client = { released: 0,
    async query(sql, params) {
      log.push(sql.split('\n')[0].slice(0, 60));
      if (/current_database/.test(sql)) return { rows: [{ d: database, v: version }] };
      if (/FROM vip_bootstrap.ledger/.test(sql)) return { rows: [...rows].map(([name, sha256]) => ({ name, sha256 })) };
      if (/INSERT INTO vip_bootstrap.ledger/.test(sql)) rows.set(params[0], params[1]);
      return { rows: [] };
    }, release() { this.released++; } };
  return { client, log, rows, connect: async () => client };
}
const full = () => plan.map(p => ({ name: p.name, sha256: p.sha }));
const run = (db, extra) => B.bootstrapStudioDatabase(db.client, { token: B.TOKEN, expectedDatabase: DB, plan, ...extra });

test('bootstrap applies the fixed order once and is idempotent', async () => {
  const db = fakeDb();
  assert.deepEqual((await run(db)).applied, B.FILES);
  assert.deepEqual([...db.rows.keys()], B.FILES);
  assert.deepEqual((await run(db)).applied, []);
});
test('bootstrap fails closed: token, wrong database, old PostgreSQL, changed file, gap, unknown entry', async () => {
  await assert.rejects(B.bootstrapStudioDatabase(fakeDb().client, { expectedDatabase: DB, plan }));
  await assert.rejects(run(fakeDb({ database: 'other' })), /Wrong database/);
  await assert.rejects(run(fakeDb({ version: 170005 })), /18/);
  await assert.rejects(run(fakeDb({ ledger: [{ name: B.FILES[0], sha256: 'x' }] })), /changed/);
  await assert.rejects(run(fakeDb({ ledger: [{ name: B.FILES[1], sha256: plan[1].sha }] })), /gap/);
  await assert.rejects(run(fakeDb({ ledger: [{ name: 'evil.sql', sha256: 'x' }] })), /Unknown/);
  await assert.rejects(B.bootstrapStudioDatabase(fakeDb().client, { token: B.TOKEN, expectedDatabase: DB, plan: plan.slice().reverse() }), /order/);
});
test('bootstrap rolls back and rethrows a failing step, and applies nothing after it', async () => {
  const db = fakeDb(); const q = db.client.query.bind(db.client);
  db.client.query = async (sql, p) => { if (sql.startsWith('-- schema.sql')) throw new Error('boom'); return q(sql, p); };
  await assert.rejects(run(db), /boom/);
  assert.ok(db.log.includes('ROLLBACK')); assert.equal(db.rows.size, 0);
});
test('the real SQL files are present in the fixed order and hashed', () => {
  const p = B.readPlan();
  assert.deepEqual(p.map(x => x.name), B.FILES);
  for (const x of p) assert.match(x.sha, /^[0-9a-f]{64}$/);
});
test('runtime verification: wrong database, missing or altered ledger refuse', async () => {
  assert.equal(await B.verifyStudioDatabase(fakeDb({ ledger: full() }), { expectedDatabase: DB, plan }), true);
  await assert.rejects(B.verifyStudioDatabase(fakeDb({ database: 'x', ledger: full() }), { expectedDatabase: DB, plan }), /Wrong database/);
  await assert.rejects(B.verifyStudioDatabase(fakeDb({ ledger: full().slice(1) }), { expectedDatabase: DB, plan }), /bootstrapped/);
  await assert.rejects(B.verifyStudioDatabase(fakeDb({ ledger: full().map(r => ({ ...r, sha256: 'z' })) }), { expectedDatabase: DB, plan }), /mismatch/);
});
test('config requires database, expected name and a bare https origin; no secrets echoed', () => {
  const ok = { DATABASE_URL: 'postgres://u:secret@h/db', VIP_EXPECTED_DATABASE: DB, VIP_TRUSTED_ORIGIN: ORIGIN };
  const c = R.loadStudioConfig(ok);
  assert.equal(c.host, 'anas-clinic-test.example.run.app'); assert.equal(c.port, 8080);
  assert.ok(!JSON.stringify(c).includes('secret'));
  for (const bad of [{ DATABASE_URL: '' }, { VIP_EXPECTED_DATABASE: 'Bad Name' }, { VIP_TRUSTED_ORIGIN: 'http://x.example' }, { VIP_TRUSTED_ORIGIN: ORIGIN + '/' }, { VIP_TRUSTED_ORIGIN: undefined }])
    assert.throws(() => R.loadStudioConfig({ ...ok, ...bad }));
});
const auth = { login: async () => ({ token: 'a'.repeat(43), expires: Date.now() + 1000 }), current: async () => ({ authenticated: false }), logout: async () => {}, withAuthorized: async () => { throw new Error('should not reach'); } };
const assets = new Map([['/', { type: 'text/html', bytes: Buffer.from('<html><head></head></html>') }], ['/index.html', { type: 'text/html', bytes: Buffer.from('<html><head></head></html>') }]]);
const config = { expectedDatabase: DB, trustedOrigin: ORIGIN, host: 'anas-clinic-test.example.run.app', port: 8080 };
const H = { host: config.host, 'x-forwarded-proto': 'https' };
test('runtime refuses to build on the wrong database', async () => {
  await assert.rejects(R.buildStudioRuntime({ pool: fakeDb({ database: 'prod', ledger: full() }), auth, config, assets }));
});
test('runtime transport, host, origin and listener guards', async () => {
  const pool = fakeDb({ ledger: B.readPlan().map(p => ({ name: p.name, sha256: p.sha })) });
  const app = await R.buildStudioRuntime({ pool, auth, config, assets });
  const t = x => app.inject(x);
  assert.equal((await t({ url: '/', headers: { host: config.host } })).statusCode, 403);
  assert.equal((await t({ url: '/', headers: { ...H, host: 'evil.example' } })).statusCode, 400);
  const ok = await t({ url: '/', headers: H });
  assert.equal(ok.statusCode, 200); assert.ok(ok.body.includes('<meta name="vip-connected-origin" content="' + ORIGIN + '">')); assert.match(ok.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal((await t({ url: '/nope', headers: H })).statusCode, 404);
  const post = (origin) => t({ method: 'POST', url: '/auth/login', headers: { ...H, 'content-type': 'application/json', ...(origin ? { origin } : {}) }, payload: { loginLabel: 'DOC1', password: 'x' } });
  assert.equal((await post('https://evil.example')).statusCode, 403);
  assert.equal((await post()).statusCode, 403);
  const login = await post(ORIGIN);
  assert.equal(login.statusCode, 200); assert.match(login.headers['set-cookie'], /^__Host-vip_session=.*Secure; HttpOnly; SameSite=Strict/);
  assert.equal((await t({ url: '/patients/search', headers: { ...H, 'sec-fetch-site': 'cross-site' } })).statusCode, 403);
  await assert.rejects(R.listenStudioRuntime(app, config, 'wrong'));
  await app.close();
  await assert.rejects(R.listenStudioRuntime({ listen() {} }, config, 'VIP_STUDIO_LISTEN'), /guarded/);
});
test('assets loader rejects unexpected types and missing index', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vip-assets-'));
  assert.throws(() => R.loadAssets(d), /index/);
  fs.writeFileSync(path.join(d, 'index.html'), '<html><head></head></html>'); assert.ok(R.loadAssets(d).has('/'));
  fs.writeFileSync(path.join(d, 'x.exe'), 'x'); assert.throws(() => R.loadAssets(d), /Unexpected/);
  fs.rmSync(d, { recursive: true });
});
test('origin stamping refuses double stamp or headless html', () => {
  const r = new Map([['/index.html', { type: 'text/html', bytes: Buffer.from('<html><head></head></html>') }]]);
  const once = R.stampOrigin(r, ORIGIN);
  assert.throws(() => R.stampOrigin(once, ORIGIN), /already/);
  assert.throws(() => R.stampOrigin(new Map([['/index.html', { type: 'text/html', bytes: Buffer.from('x') }]]), ORIGIN), /head/);
});
test('config parses the emergency lockdown flag', () => {
  const base = { DATABASE_URL: 'postgres://u:secret@h/db', VIP_EXPECTED_DATABASE: DB, VIP_TRUSTED_ORIGIN: ORIGIN };
  assert.equal(R.loadStudioConfig(base).lockdown, false);
  assert.equal(R.loadStudioConfig({ ...base, VIP_LOCKDOWN: '1' }).lockdown, true);
  assert.equal(R.loadStudioConfig({ ...base, VIP_LOCKDOWN: 'yes' }).lockdown, false);
});
test('clientSource prefers the Cloud Run real client IP and falls back safely', () => {
  const req = (headers, ip) => ({ headers, raw: { socket: { remoteAddress: ip } } });
  assert.equal(R.clientSource(req({ 'x-forwarded-for': '203.0.113.7' }, '10.0.0.1')), '203.0.113.7');
  assert.equal(R.clientSource(req({ 'x-forwarded-for': '1.1.1.1, 203.0.113.7' }, '10.0.0.1')), '203.0.113.7');
  assert.equal(R.clientSource(req({ 'x-forwarded-for': '1.1.1.1, 203.0.113.7, 10.0.0.9' }, '10.0.0.1'), 2), '203.0.113.7');
  assert.equal(R.clientSource(req({ 'x-forwarded-for': '203.0.113.7' }, '10.0.0.1'), 2), '10.0.0.1');
  assert.equal(R.clientSource(req({}, '10.0.0.1')), '10.0.0.1');
});
test('a forged X-Forwarded-For cannot choose the rate-limit source', () => {
  const req = { headers: { 'x-forwarded-for': '9.9.9.9, 203.0.113.7' }, raw: { socket: { remoteAddress: '10.0.0.1' } } };
  assert.equal(R.clientSource(req), '203.0.113.7');
});
test('rate limiter keeps counters when the bucket table fills (no clear-all reset)', () => {
  const rl = R.createRateLimiter({ limit: 2, windowMs: 60000, maxBuckets: 5 });
  rl('victim'); rl('victim');
  assert.ok(rl('victim') > 0);
  for (let i = 0; i < 50; i++) rl('forged-' + i);
  assert.ok(rl('victim') > 0, 'victim stays limited after the flood');
});
test('lockdown blocks logins and writes but keeps reads, and the per-source budget returns 429', async () => {
  const pool = fakeDb({ ledger: B.readPlan().map(p => ({ name: p.name, sha256: p.sha })) });
  const guarded = { ...config, lockdown: true, rateLimit: { limit: 3, windowMs: 60000 } };
  const app = await R.buildStudioRuntime({ pool, auth, config: guarded, assets });
  const t = x => app.inject(x);
  assert.equal((await t({ url: '/', headers: H })).statusCode, 200);
  const post = () => t({ method: 'POST', url: '/auth/login', headers: { ...H, 'content-type': 'application/json', origin: ORIGIN }, payload: { loginLabel: 'DOC1', password: 'x' } });
  assert.equal((await post()).statusCode, 503);
  assert.equal((await post()).statusCode, 503);
  assert.equal((await t({ url: '/', headers: H })).statusCode, 200);
  assert.equal((await t({ url: '/', headers: H })).statusCode, 200);
  assert.equal((await t({ url: '/', headers: H })).statusCode, 429);
  await app.close();
  const open = await R.buildStudioRuntime({ pool, auth, config: { ...config, rateLimit: { limit: 3, windowMs: 1 } }, assets });
  const t2 = x => open.inject(x);
  assert.equal((await t2({ url: '/', headers: H })).statusCode, 200);
  await new Promise(r => setTimeout(r, 5));
  assert.equal((await t2({ url: '/', headers: H })).statusCode, 200);
  await open.close();
});
