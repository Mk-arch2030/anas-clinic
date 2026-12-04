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
