'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { registerDelegationRoutes } = require('./delegation-routes'); const { authorize } = require('../auth/authorization');
function harness(role, row) {
  const routes = {}; const scope = { get: (u, ...a) => routes['GET ' + u] = a.at(-1), post: (u, ...a) => routes['POST ' + u] = a.at(-1) };
  const st = { row: { nurse_id: 'n', mode: 'LIMITED', capabilities: [], version: 1, ...row }, queries: [] };
  const client = { query: async (sql, p) => { st.queries.push(sql);
    if (/^SELECT/.test(sql)) return { rows: [st.row] };
    if (/^UPDATE/.test(sql)) { if (p[3] !== st.row.version) return { rows: [] }; st.row = { ...st.row, capabilities: p[0], version: st.row.version + 1 }; return { rows: [st.row] }; } } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'd' };
  const auth = { withAuthorized: async (_t, op, _c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'd', doctor_id: 'x', mode: 'LIMITED', capabilities: [] }, grantor: { actor_role: 'DOCTOR', actor_id: 'x', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerDelegationRoutes(scope, { auth, cookieToken: () => 't' });
  return { st, call: (k, body) => routes[k]({ headers: {}, body }) };
}
const code = p => p.then(() => 200, e => e.statusCode ?? 500);
test('Doctor grants and revokes one capability at a time, version moves each change', async () => {
  const h = harness('Doctor');
  assert.deepEqual(await h.call('POST /delegations/nurse/grant', { capability: 'ARRIVAL', expectedVersion: 1 }), { mode: 'LIMITED', capabilities: ['ARRIVAL'], version: 2 });
  assert.deepEqual(await h.call('POST /delegations/nurse/grant', { capability: 'ARRIVAL', expectedVersion: 2 }), { mode: 'LIMITED', capabilities: ['ARRIVAL'], version: 2 });
  assert.deepEqual(await h.call('POST /delegations/nurse/revoke', { capability: 'ARRIVAL', expectedVersion: 2 }), { mode: 'LIMITED', capabilities: [], version: 3 });
});
test('stale version, unknown capability, extra fields, FULL mode are refused', async () => {
  const h = harness('Doctor');
  assert.equal(await code(h.call('POST /delegations/nurse/grant', { capability: 'ARRIVAL', expectedVersion: 9 })), 409);
  assert.equal(await code(h.call('POST /delegations/nurse/grant', { capability: 'CASE_CREATE', expectedVersion: 1 })), 400);
  assert.equal(await code(h.call('POST /delegations/nurse/grant', { capability: 'ARRIVAL', expectedVersion: 1, nurseId: 'x' })), 400);
  assert.equal(await code(harness('Doctor', { mode: 'FULL' }).call('POST /delegations/nurse/grant', { capability: 'EXIT', expectedVersion: 1 })), 409);
});
test('a Nurse session can read, grant and revoke nothing and no query runs', async () => {
  const h = harness('Nurse');
  for (const [k, b] of [['GET /delegations/nurse'], ['POST /delegations/nurse/grant', { capability: 'ARRIVAL', expectedVersion: 1 }], ['POST /delegations/nurse/revoke', { capability: 'ARRIVAL', expectedVersion: 1 }]])
    assert.equal(await code(h.call(k, b)), 403);
  assert.equal(h.st.queries.length, 0);
});

// Stage A1: GET /staff/nurse is read only, Doctor only, selects no password data.
function staffHarness(role, rows) {
  const routes = {}; const scope = { get: (u, ...a) => routes['GET ' + u] = a.at(-1), post: (u, ...a) => routes['POST ' + u] = a.at(-1) };
  const queries = [];
  const client = { query: async sql => { queries.push(sql); return { rows }; } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'd' };
  const auth = { withAuthorized: async (_t, op, _c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'd', doctor_id: 'x', mode: 'LIMITED', capabilities: [] }, grantor: { actor_role: 'DOCTOR', actor_id: 'x', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerDelegationRoutes(scope, { auth, cookieToken: () => 't' });
  return { queries, call: () => routes['GET /staff/nurse']({ headers: {} }) };
}
test('A1: Doctor reads the Nurse label and state; the query never selects a verifier or password column', async () => {
  const h = staffHarness('Doctor', [{ login_label: 'MR_ROBY', lifecycle_state: 'ACTIVE', enabled: true }]);
  assert.deepEqual(await h.call(), { loginLabel: 'MR_ROBY', lifecycle: 'ACTIVE', signInEnabled: true });
  assert.equal(h.queries.length, 1);
  assert.ok(/^\s*SELECT/i.test(h.queries[0]) && !/verifier|password|UPDATE|INSERT|DELETE/i.test(h.queries[0]));
});
test('A1: zero or several Nurse rows give 409, a Nurse session gets 403 and no query runs', async () => {
  assert.equal(await code(staffHarness('Doctor', []).call()), 409);
  assert.equal(await code(staffHarness('Doctor', [{}, {}]).call()), 409);
  const n = staffHarness('Nurse', [{ login_label: 'X', lifecycle_state: 'ACTIVE', enabled: true }]);
  assert.equal(await code(n.call()), 403);
  assert.equal(n.queries.length, 0);
});

// Stage A2: POST /staff/nurse/sign-in changes only credentials.enabled, Doctor only, CSRF checked, idempotent.
function signInHarness(role, rows) {
  const routes = {}; const scope = { get: (u, ...a) => routes['GET ' + u] = a.at(-1), post: (u, ...a) => routes['POST ' + u] = a.at(-1) };
  const queries = [];
  const client = { query: async (sql, params) => { queries.push({ sql, params }); return { rows: /^\s*UPDATE/i.test(sql) ? [{ enabled: params[0] }] : rows }; } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'd' };
  const auth = { withAuthorized: async (_t, op, c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'd', doctor_id: 'x', mode: 'LIMITED', capabilities: [] }, grantor: { actor_role: 'DOCTOR', actor_id: 'x', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerDelegationRoutes(scope, { auth, cookieToken: () => 't' });
  return { queries, call: body => routes['POST /staff/nurse/sign-in']({ headers: { 'x-csrf-token': 'c' }, body }) };
}
const NR = [{ actor_id: 'n1', login_label: 'MR_ROBY', lifecycle_state: 'ACTIVE', enabled: true }];
test('A2: Doctor turns sign-in off; only credentials.enabled is updated, for the Nurse row only, no password column touched', async () => {
  const h = signInHarness('Doctor', NR);
  assert.deepEqual(await h.call({ enabled: false }), { loginLabel: 'MR_ROBY', lifecycle: 'ACTIVE', signInEnabled: false });
  const up = h.queries.filter(q => /^\s*UPDATE/i.test(q.sql));
  assert.equal(up.length, 1);
  assert.ok(/UPDATE vip_auth\.credentials SET enabled = \$1, updated_at = CURRENT_TIMESTAMP WHERE actor_id = \$2/.test(up[0].sql) && !/verifier|version/i.test(up[0].sql));
  assert.deepEqual(up[0].params, [false, 'n1']);
});
test('A2: already in the requested state writes nothing; bad bodies give 400; Nurse gets 403 with no query; 0 or 2 rows give 409', async () => {
  const same = signInHarness('Doctor', NR);
  assert.equal((await same.call({ enabled: true })).signInEnabled, true);
  assert.equal(same.queries.filter(q => /^\s*UPDATE/i.test(q.sql)).length, 0);
  for (const bad of [undefined, {}, { enabled: 'no' }, { enabled: false, x: 1 }, [true]]) assert.equal(await code(signInHarness('Doctor', NR).call(bad)), 400);
  const n = signInHarness('Nurse', NR); assert.equal(await code(n.call({ enabled: false })), 403); assert.equal(n.queries.length, 0);
  assert.equal(await code(signInHarness('Doctor', []).call({ enabled: false })), 409);
  assert.equal(await code(signInHarness('Doctor', [NR[0], NR[0]]).call({ enabled: false })), 409);
});

// Stage B1: GET /staff/nurses lists every Nurse of this Doctor, read only, Doctor only, no password data, with the limit constant.
function listHarness(role, rows) {
  const routes = {}; const scope = { get: (u, ...a) => routes['GET ' + u] = a.at(-1), post: (u, ...a) => routes['POST ' + u] = a.at(-1) };
  const queries = [];
  const client = { query: async (sql, params) => { queries.push({ sql, params }); return { rows }; } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'd' };
  const auth = { withAuthorized: async (_t, op, _c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'd', doctor_id: 'x', mode: 'LIMITED', capabilities: [] }, grantor: { actor_role: 'DOCTOR', actor_id: 'x', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerDelegationRoutes(scope, { auth, cookieToken: () => 't' });
  return { queries, call: () => routes['GET /staff/nurses']({ headers: {} }) };
}
test('B1: Doctor lists all own nurses with the limit; query is read only, scoped to the Doctor, selects no verifier', async () => {
  const { MAX_NURSES } = require('./delegation-routes');
  const h = listHarness('Doctor', [{ nurse_id: 'n1', login_label: 'MR_ROBY', lifecycle_state: 'ACTIVE', enabled: true }, { nurse_id: 'n2', login_label: 'MS_NOUR', lifecycle_state: 'ACTIVE', enabled: false }]);
  assert.deepEqual(await h.call(), { nurses: [{ nurseId: 'n1', loginLabel: 'MR_ROBY', lifecycle: 'ACTIVE', signInEnabled: true }, { nurseId: 'n2', loginLabel: 'MS_NOUR', lifecycle: 'ACTIVE', signInEnabled: false }], limit: MAX_NURSES });
  assert.equal(MAX_NURSES, 2);
  assert.equal(h.queries.length, 1); assert.deepEqual(h.queries[0].params, ['d']);
  assert.ok(/^\s*SELECT/i.test(h.queries[0].sql) && /WHERE d\.doctor_id = \$1/.test(h.queries[0].sql) && !/verifier|password|UPDATE|INSERT|DELETE/i.test(h.queries[0].sql));
  assert.deepEqual((await listHarness('Doctor', []).call()).nurses, []);
});
test('B1: a Nurse session gets 403 and no query runs', async () => {
  const n = listHarness('Nurse', [{}]); assert.equal(await code(n.call()), 403); assert.equal(n.queries.length, 0);
});

// Stage B2: per-Nurse routes. The Nurse is named in the path and must belong to this Doctor.
const N1 = '11111111-1111-4111-8111-111111111111', N2 = '22222222-2222-4222-8222-222222222222';
function b2Harness(role) {
  const routes = {}; const scope = { get: (u, ...a) => routes['GET ' + u] = a.at(-1), post: (u, ...a) => routes['POST ' + u] = a.at(-1) };
  const db = { [N1]: { nurse_id: N1, mode: 'LIMITED', capabilities: [], version: 1, enabled: true }, [N2]: { nurse_id: N2, mode: 'LIMITED', capabilities: ['EXIT'], version: 5, enabled: true } };
  const queries = [];
  const client = { query: async (sql, p) => { queries.push({ sql, p });
    if (/^SELECT/.test(sql)) { const r = db[p[1]]; return { rows: r && p[0] === 'd' ? [{ ...r, login_label: 'L' + r.nurse_id[0], lifecycle_state: 'ACTIVE', actor_id: r.nurse_id }] : [] }; }
    if (/UPDATE vip_auth.delegations/.test(sql)) { const r = db[p[1]]; if (p[3] !== r.version) return { rows: [] }; r.capabilities = p[0]; r.version++; return { rows: [r] }; }
    if (/UPDATE vip_auth.credentials/.test(sql)) { db[p[1]].enabled = p[0]; return { rows: [{ enabled: p[0] }] }; } } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'd' };
  const auth = { withAuthorized: async (_t, op, _c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'd', doctor_id: 'x', mode: 'LIMITED', capabilities: [] }, grantor: { actor_role: 'DOCTOR', actor_id: 'x', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerDelegationRoutes(scope, { auth, cookieToken: () => 't' });
  return { db, queries, call: (k, nurseId, body) => routes[k]({ headers: {}, params: { nurseId }, body }) };
}
test('B2: grants are per Nurse; changing one Nurse never touches the other', async () => {
  const h = b2Harness('Doctor');
  assert.deepEqual(await h.call('POST /delegations/nurses/:nurseId/grant', N1, { capability: 'ARRIVAL', expectedVersion: 1 }), { mode: 'LIMITED', capabilities: ['ARRIVAL'], version: 2 });
  assert.deepEqual(await h.call('GET /delegations/nurses/:nurseId', N2), { mode: 'LIMITED', capabilities: ['EXIT'], version: 5 });
  assert.deepEqual(await h.call('POST /delegations/nurses/:nurseId/revoke', N2, { capability: 'EXIT', expectedVersion: 5 }), { mode: 'LIMITED', capabilities: [], version: 6 });
  assert.deepEqual(h.db[N1].capabilities, ['ARRIVAL']);
});
test('B2: unknown Nurse is 404, bad id or stale version or extra fields are refused', async () => {
  const h = b2Harness('Doctor');
  assert.equal(await code(h.call('GET /delegations/nurses/:nurseId', '33333333-3333-4333-8333-333333333333')), 404);
  assert.equal(await code(h.call('GET /delegations/nurses/:nurseId', 'x; DROP')), 400);
  assert.equal(await code(h.call('POST /delegations/nurses/:nurseId/grant', N1, { capability: 'ARRIVAL', expectedVersion: 9 })), 409);
  assert.equal(await code(h.call('POST /staff/nurses/:nurseId/sign-in', N1, { enabled: true, extra: 1 })), 400);
});
test('B2: sign-in switch changes only the named Nurse credential row; idempotent', async () => {
  const h = b2Harness('Doctor');
  assert.deepEqual(await h.call('POST /staff/nurses/:nurseId/sign-in', N2, { enabled: false }), { loginLabel: 'L2', lifecycle: 'ACTIVE', signInEnabled: false });
  assert.equal(h.db[N2].enabled, false); assert.equal(h.db[N1].enabled, true);
  const n = h.queries.length;
  assert.equal((await h.call('POST /staff/nurses/:nurseId/sign-in', N2, { enabled: false })).signInEnabled, false);
  assert.ok(!h.queries.slice(n).some(q => /^UPDATE/.test(q.sql)));
});
test('B2: a Nurse session can do none of it and no query runs', async () => {
  const h = b2Harness('Nurse');
  for (const [k, b] of [['GET /delegations/nurses/:nurseId'], ['POST /delegations/nurses/:nurseId/grant', { capability: 'ARRIVAL', expectedVersion: 1 }], ['POST /staff/nurses/:nurseId/sign-in', { enabled: false }]])
    assert.equal(await code(h.call(k, N1, b)), 403);
  assert.equal(h.queries.length, 0);
});

// Stage B3: POST /staff/nurses adds a Nurse (all three rows or none), password generated by the server and returned once.
function b3Harness(role, { existing = 1, labelTaken = false, failAt } = {}) {
  const routes = {}; const scope = { get: (u, ...a) => routes['GET ' + u] = a.at(-1), post: (u, ...a) => routes['POST ' + u] = a.at(-1) };
  const log = [];
  const client = { query: async (sql, p) => { log.push({ sql, p });
    if (/pg_advisory_xact_lock/.test(sql)) return { rows: [] };
    if (/count\(\*\)/.test(sql)) return { rows: [{ n: existing }] };
    if (/^SELECT 1/.test(sql)) return { rows: labelTaken ? [{}] : [] };
    if (failAt && sql.includes(failAt)) throw new Error('db');
    if (/INSERT INTO public.actors/.test(sql)) return { rows: [{ actor_id: N2 }] };
    return { rows: [] }; } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'd' };
  const auth = { withAuthorized: async (_t, op, _c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'd', doctor_id: 'x', mode: 'LIMITED', capabilities: [] }, grantor: { actor_role: 'DOCTOR', actor_id: 'x', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerDelegationRoutes(scope, { auth, cookieToken: () => 't', verifier: async pw => 'VERIFIER(' + pw.length + ')', makePassword: () => 'Abcdefgh234567' });
  return { log, call: body => routes['POST /staff/nurses']({ headers: {}, body }) };
}
test('B3: Doctor adds a Nurse: label uppercased, LIMITED with no capabilities, password returned once, only the verifier stored', async () => {
  const h = b3Harness('Doctor');
  const r = await h.call({ loginLabel: 'ms_nour' });
  assert.deepEqual(r, { nurseId: N2, loginLabel: 'MS_NOUR', lifecycle: 'ACTIVE', signInEnabled: true, password: 'Abcdefgh234567' });
  const inserts = h.log.filter(q => /^INSERT/.test(q.sql));
  assert.equal(inserts.length, 3);
  assert.deepEqual(inserts[1].p, [N2, 'MS_NOUR', 'VERIFIER(14)']);
  assert.ok(/'LIMITED',ARRAY\[\]::text\[\],1/.test(inserts[2].sql) && inserts[2].p[1] === 'd');
  assert.ok(!JSON.stringify(h.log).includes('Abcdefgh234567'));
});
test('B3: at the limit, a taken label, a bad body or a Nurse session is refused and nothing is inserted', async () => {
  for (const [h, body, want] of [[b3Harness('Doctor', { existing: 2 }), { loginLabel: 'NEWONE' }, 409], [b3Harness('Doctor', { labelTaken: true }), { loginLabel: 'NEWONE' }, 409],
    [b3Harness('Doctor'), { loginLabel: 'x' }, 400], [b3Harness('Doctor'), { loginLabel: 'NEWONE', role: 'DOCTOR' }, 400], [b3Harness('Nurse'), { loginLabel: 'NEWONE' }, 403]]) {
    assert.equal(await code(h.call(body)), want); assert.equal(h.log.filter(q => /^INSERT/.test(q.sql)).length, 0);
  }
});
