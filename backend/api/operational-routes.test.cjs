'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { registerOperationalRoutes } = require('./operational-routes'); const { authorize, CAPABILITIES } = require('../auth/authorization');
function harness(role, rows) {
  const routes = {}; const scope = { get: (u, ...a) => routes['GET ' + u] = a.at(-1), post: (u, ...a) => routes['POST ' + u] = a.at(-1) };
  const queries = [];
  const client = { query: async (sql, p) => { queries.push({ sql, p }); if (/clinic_days/.test(sql)) return { rows: [{ clinic_day_id: 'd1' }] }; if (/count\(\*\)/.test(sql)) return { rows: [{ n: 3 }] }; return { rows }; } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'n1' };
  const auth = { withAuthorized: async (_t, op, _c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'n1', doctor_id: 'x', mode: 'LIMITED', capabilities: ['OPERATIONAL_VIEW'] }, grantor: { actor_role: 'DOCTOR', actor_id: 'x', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerOperationalRoutes(scope, { auth, cookieToken: () => 't' });
  return { queries, call: () => routes['GET /me/capabilities']({ headers: {} }), counter: () => routes['GET /operational/counter']({ headers: {} }), routes };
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

test('C2: counter route returns only name, CPN, two-value status and a count; read-only SQL; needs OPERATIONAL_VIEW (Nurse may)', async () => {
  const h = harness('Nurse', [{ visit_id: 'v1', encounter_status: 'WITH_DOCTOR', name: 'N', clinic_patient_number: 'CPN-1', secret: 'x' }]);
  const r = await h.counter();
  assert.deepEqual(r, { dayOpen: true, inExam: [{ visitId: 'v1', patientName: 'N', patientNumber: 'CPN-1', status: 'WITH_DOCTOR' }], doneToday: 3 });
  assert.ok(h.queries.every(q => /^\s*SELECT/i.test(q.sql) && !/UPDATE|INSERT|DELETE|visit_consultations/i.test(q.sql)));
});
