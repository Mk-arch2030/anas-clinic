'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { registerOperationalRoutes } = require('./operational-routes'); const { authorize, CAPABILITIES } = require('../auth/authorization');
function harness(role, rows) {
  const routes = {}; const scope = { get: (u, ...a) => routes['GET ' + u] = a.at(-1), post: (u, ...a) => routes['POST ' + u] = a.at(-1) };
  const queries = [];
  const client = { query: async (sql, p) => { queries.push({ sql, p }); return { rows }; } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'n1' };
  const auth = { withAuthorized: async (_t, op, _c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'n1', doctor_id: 'x', mode: 'LIMITED', capabilities: [] }, grantor: { actor_role: 'DOCTOR', actor_id: 'x', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerOperationalRoutes(scope, { auth, cookieToken: () => 't' });
  return { queries, call: () => routes['GET /me/capabilities']({ headers: {} }) };
}
test('C1: a Nurse reads only her own capabilities (known values, sorted, own row only); no write, no Clinic Day needed', async () => {
  const h = harness('Nurse', [{ capabilities: ['VISIT_START', 'ARRIVAL', 'NOT_A_REAL_ONE'] }]);
  assert.deepEqual(await h.call(), { role: 'Nurse', capabilities: ['ARRIVAL', 'VISIT_START'] });
  assert.equal(h.queries.length, 1); assert.deepEqual(h.queries[0].p, ['n1']); assert.ok(/^\s*SELECT/i.test(h.queries[0].sql) && !/UPDATE|INSERT|DELETE|clinic_days/i.test(h.queries[0].sql));
  assert.deepEqual(await harness('Nurse', []).call(), { role: 'Nurse', capabilities: [] });
});
test('C1: a Doctor gets the full list without any query', async () => {
  const h = harness('Doctor', []);
  assert.deepEqual(await h.call(), { role: 'Doctor', capabilities: [...CAPABILITIES] }); assert.equal(h.queries.length, 0);
});
