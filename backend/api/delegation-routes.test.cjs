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
