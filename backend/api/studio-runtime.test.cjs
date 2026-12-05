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

// Local loopback TLS mode (VIP_LOCAL_TLS_KEY / VIP_LOCAL_TLS_CERT). The PEM pair below is a
// throwaway self-signed test fixture generated for these tests only; it protects nothing real.
const TLS_KEY = `-----BEGIN PRIVATE KEY-----
MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQDbiDd8G2wNaUkw
6lubrU1zY7nA4juAfaM3V/NBtpy5NKe8Pv6Q7LwYTnsEiSGcjTgfXfLZh2gmzPMt
OveTbr2uAWKsEzYaOmA0DXXdYPcyrCgsfh4YDR4WdvUKCaJwrGoG48D07zMfUTW2
hu9bZl5qMcPrH8vFwPHVbj+Rwy9rncydDWjyqnZIXfb6kHCwWumPKhL4DOKc+vZV
JxYIWY5QrYDq2jxP4tYwiaDuWpxuV/r9ah4GcF79KGdm69orV/RccUleQzTmLsoN
CudaDcMHdh/OCJNA8Odn0mLVULjKytfOdINIwKpam8Y8DsP9CSqlBWt6I396t/RT
CdGhW4O1AgMBAAECggEAAlcztj5JmuQAPIYHJ4QDwyLxUFHpLf/I7XZh2NXEWoIp
9qsaRjvL7ptpmt0Gb3ee/VCgXfrgXKeLQTRzfs4rtg78ORb0WPe93lg1ZUCbKh5l
SEIo+nsrUrR+fNao9XgVIlEr1cC2JBOW1cUfCLOw9oNk0h0y7D8YJP0prtlsqEJP
pSspBLqArNPZqMDzE78oIWWF6/hxAl2Z9HUTe0wCLTbKyI/leptYsQBk9FR7Azls
bsNOM3M+bY58eFCBYDCAkzZhagU6vbR5aGlIOIYr1kt/FmOHzkJcENozPeWJsYln
+7dyEtQ9lloDiyzdUHQhpU9if1ZG//nBUQ2KIn3QQQKBgQDl042OT836XZSYbOj9
GvKHelEIUa7DEtSDRnve3CmbaZbEyp70rYcWUQIHfuXEzJKYux7o+pxQ/gomcyQx
n3faPWH5JUL/ikIyzL6Pa+30ldJaBqrdLidTGLtyElpGDccigOfe1NG5xDs+tWXa
uznLmJ4gjJfpivfvJ8i2x6OvwQKBgQD0iIpRkEKlAzt/fQk+BZ0vaVTB7ZW6IFIc
8G6amLpDPTJliH02DB6jz2DHylbzCNXnjHzdBit6bFPTTERWUR4yORaYKKUR79uy
UBL1W0ABkJE48766RabuFUoDr4jHhnsLoRuC683QZ6DGGxKcwK9ehTPL/dbvJWvU
4O8nHMhQ9QKBgDEAMv01rLAFxcnd5qsYVL9n5+EDMWSsHh1DKOPyQvi8wYWBwfRf
Dx9F9E3O04RrLZJcyxFXZX6rO1TJVd0yp+YjEkGBnVBIlSapmrOPinOMggXpyAJS
ddX0vvpqSU8IXv3PSCCtdW3LFeqf2HCTXJY5GvXLpBQKKiSWcefulsrBAoGBALoY
S0OFSOKxkg8UxfrYZOYW//TR7XeHb1Yst8+ZWW8gXIEenUOLd6nsgVeqqf8tAzTD
GqdOMbpqRGTyjrMt6pAIGCTWEcGTy5tpCvSEbDKEpbA09zplFYPs2bXyWWKW+n9A
LWK2N5xZsOXy5ng6v3tsXZ3p4S+ASA7q27XlVqEdAoGBAOV6p5Au0EbRAPvhgrrk
OmnMY50yWcia8cr6MuC360ynIub8UEVq3V1F3C7ASXZXNadTqxCRmN9YxavSHqZp
XBvpKnwTmOX7m3oBRgLIDoDpMjaSl8zXPipIDSRqMjh6xpI+dCcQn0sjwGuiZwLu
RNNoeiFagZ6CUZGddYaLW6Gi
-----END PRIVATE KEY-----`;
const TLS_CERT = `-----BEGIN CERTIFICATE-----
MIIDJTCCAg2gAwIBAgIUELVoDCLn527SYzdUyxeSfZinm34wDQYJKoZIhvcNAQEL
BQAwFDESMBAGA1UEAwwJbG9jYWxob3N0MB4XDTI2MTIwMzEzNTgzMloXDTM2MTEz
MDEzNTgzMlowFDESMBAGA1UEAwwJbG9jYWxob3N0MIIBIjANBgkqhkiG9w0BAQEF
AAOCAQ8AMIIBCgKCAQEA24g3fBtsDWlJMOpbm61Nc2O5wOI7gH2jN1fzQbacuTSn
vD7+kOy8GE57BIkhnI04H13y2YdoJszzLTr3k269rgFirBM2GjpgNA113WD3Mqwo
LH4eGA0eFnb1CgmicKxqBuPA9O8zH1E1tobvW2ZeajHD6x/LxcDx1W4/kcMva53M
nQ1o8qp2SF32+pBwsFrpjyoS+AzinPr2VScWCFmOUK2A6to8T+LWMImg7lqcblf6
/WoeBnBe/ShnZuvaK1f0XHFJXkM05i7KDQrnWg3DB3YfzgiTQPDnZ9Ji1VC4ysrX
znSDSMCqWpvGPA7D/QkqpQVreiN/erf0UwnRoVuDtQIDAQABo28wbTAdBgNVHQ4E
FgQUx2SEOlMT2+LWPQcoV8gYKA7OcewwHwYDVR0jBBgwFoAUx2SEOlMT2+LWPQco
V8gYKA7OcewwDwYDVR0TAQH/BAUwAwEB/zAaBgNVHREEEzARgglsb2NhbGhvc3SH
BH8AAAEwDQYJKoZIhvcNAQELBQADggEBAAx9GO0JPFyXNzyJXVrLsANYZbzt4OSZ
9zXAhFO226NGGrM+h5N79r6qDrYAKMoQeb3JRedJlPBWEPyri0bj1ghpo48QTg1Q
mXvWp9fVVJB6b/93Vp+g1a1mxmAhJDQDo8UBwdZRXksxEboJGD1kJtf4Iqc/zJ+a
OQ6IurOp1HhmEk46iaQ+h/LVkKj8tySlpWH8OsrW+oWWwcgWZZBzFv6yyHQeddF1
rbIry4bfnRiG+MfzmpmCJkeOOeFrpwgz83qexdv1+B+FN+wKk3ZBZw2biniVcpCi
QPcPKQH09oHd+kqCkSvvTv0CLFyvWgXWTNih8ZrbECqSZXDOGC2uVB8=
-----END CERTIFICATE-----`;
test('local TLS config: both files together, loopback origin only, production unaffected', () => {
  const base = { DATABASE_URL: 'postgres://u:secret@h/db', VIP_EXPECTED_DATABASE: DB, VIP_TRUSTED_ORIGIN: 'https://localhost:8443' };
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vip-tls-'));
  const k = path.join(d, 'k.pem'), c = path.join(d, 'c.pem');
  fs.writeFileSync(k, TLS_KEY); fs.writeFileSync(c, TLS_CERT);
  assert.throws(() => R.loadStudioConfig({ ...base, VIP_LOCAL_TLS_KEY: k }), /together/);
  assert.throws(() => R.loadStudioConfig({ ...base, VIP_LOCAL_TLS_CERT: c }), /together/);
  assert.throws(() => R.loadStudioConfig({ ...base, VIP_LOCAL_TLS_KEY: k, VIP_LOCAL_TLS_CERT: c, VIP_TRUSTED_ORIGIN: ORIGIN }), /loopback/);
  const conf = R.loadStudioConfig({ ...base, VIP_LOCAL_TLS_KEY: k, VIP_LOCAL_TLS_CERT: c });
  assert.equal(conf.localTls.key.toString(), TLS_KEY);
  assert.equal(conf.localTls.cert.toString(), TLS_CERT);
  assert.equal(R.loadStudioConfig({ DATABASE_URL: 'postgres://u:secret@h/db', VIP_EXPECTED_DATABASE: DB, VIP_TRUSTED_ORIGIN: ORIGIN }).localTls, null);
  fs.rmSync(d, { recursive: true });
});
test('local TLS mode serves without the proxy header and keeps the other guards', async () => {
  const pool = fakeDb({ ledger: B.readPlan().map(p => ({ name: p.name, sha256: p.sha })) });
  const local = { ...config, trustedOrigin: 'https://localhost:8443', host: 'localhost:8443', port: 8443, localTls: { key: TLS_KEY, cert: TLS_CERT } };
  const app = await R.buildStudioRuntime({ pool, auth, config: local, assets });
  const t = x => app.inject(x);
  const ok = await t({ url: '/', headers: { host: 'localhost:8443' } });
  assert.equal(ok.statusCode, 200);
  assert.ok(ok.body.includes('<meta name="vip-connected-origin" content="https://localhost:8443">'));
  assert.equal((await t({ url: '/', headers: { host: 'evil.example' } })).statusCode, 400);
  assert.equal((await t({ url: '/nope', headers: { host: 'localhost:8443' } })).statusCode, 404);
  await app.close();
  const prod = await R.buildStudioRuntime({ pool, auth, config, assets });
  assert.equal((await prod.inject({ url: '/', headers: { host: config.host } })).statusCode, 403);
  await prod.close();
});
test('local TLS listener binds 127.0.0.1 only', async () => {
  const pool = fakeDb({ ledger: B.readPlan().map(p => ({ name: p.name, sha256: p.sha })) });
  const local = { ...config, trustedOrigin: 'https://localhost:18443', host: 'localhost:18443', port: 18443, localTls: { key: TLS_KEY, cert: TLS_CERT } };
  const app = await R.buildStudioRuntime({ pool, auth, config: local, assets });
  await R.listenStudioRuntime(app, local, 'VIP_STUDIO_LISTEN');
  assert.equal(app.server.address().address, '127.0.0.1');
  assert.equal(app.server.address().port, 18443);
  await app.close();
});
test('a rebuilt bundle is served without restarting the server, and only from the assets directory', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vip-assets-'));
  try {
    fs.writeFileSync(path.join(d, 'index.html'), '<html><head></head></html>');
    fs.writeFileSync(path.join(d, 'app-1.js'), 'first');
    assert.equal(R.serveAsset(d, '/app-1.js', ORIGIN).bytes.toString(), 'first');
    fs.writeFileSync(path.join(d, 'app-1.js'), 'second');
    fs.writeFileSync(path.join(d, 'app-2.js'), 'new bundle');
    assert.equal(R.serveAsset(d, '/app-1.js', ORIGIN).bytes.toString(), 'second');
    assert.equal(R.serveAsset(d, '/app-2.js', ORIGIN).bytes.toString(), 'new bundle');
    const html = R.serveAsset(d, '/', ORIGIN).bytes.toString();
    assert.ok(html.includes('vip-connected-origin'));
    assert.equal(R.serveAsset(d, '/', ORIGIN).bytes.toString(), html);
    assert.ok(!fs.readFileSync(path.join(d, 'index.html'), 'utf8').includes('vip-connected-origin'));
    fs.writeFileSync(path.join(d, 'x.exe'), 'x');
    assert.equal(R.serveAsset(d, '/x.exe', ORIGIN), null);
    assert.equal(R.serveAsset(d, '/missing.js', ORIGIN), null);
    assert.equal(R.serveAsset(d, '/../secret.js', ORIGIN), null);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
