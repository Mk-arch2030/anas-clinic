'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { registerVisitStartRoutes } = require('./visit-start-routes'); const { authorize } = require('../auth/authorization');
const C = 'a6000000-0000-4600-8600-0000000000c1', AR = 'a6000000-0000-4600-8600-0000000000a1', P = 'a6000000-0000-4600-8600-0000000000b1', O = 'a6000000-0000-4600-8600-0000000000d1';
function harness(role, caps, o = {}) {
  let handler; const scope = { get: () => {}, post: (u, ...a) => { if (u === '/visits/start') handler = a.at(-1); } };
  const st = { receipts: [], visits: 0, used: false };
  const client = { query: async (sql, p) => {
    if (/FROM vip_auth\.delegations/.test(sql)) return { rows: o.noDelegation ? [] : [{ capabilities: caps }] };
    if (/FROM vip_clinical\.operation_receipts/.test(sql)) return { rows: st.receipts.filter(r => r.operation_id === p[1]) };
    if (/FROM public\.clinic_days/.test(sql)) return { rows: o.days ?? [{ clinic_day_id: 'CD1' }] };
    if (/FROM vip_clinical\.arrivals/.test(sql)) return { rows: o.noArrival ? [] : [{ arrival_id: AR, patient_id: P, clinic_day_id: o.arrivalDay ?? 'CD1', arrival_condition: 'Moderately Unwell', patient_words: 'جاي بصداع' }] };
    if (/^SELECT visit_id FROM vip_clinical\.visits/.test(sql.trim())) {
      // The real query only returns the Visit that still holds the Case's day slot (migration 023).
      const slot = o.dayVisit ? [{ visit_id: 'v0', blocks_replacement: o.dayVisitBlocks !== false }] : (st.visits ? [{ visit_id: 'v0', blocks_replacement: true }] : []);
      return { rows: /blocks_replacement/.test(sql) ? slot.filter(r => r.blocks_replacement) : slot }; }
    if (/FROM vip_clinical\.visit_arrivals/.test(sql)) return { rows: o.used || st.used ? [{ visit_id: 'v' }] : [] };
    if (/FROM vip_clinical\.cases/.test(sql)) return { rows: o.noCase ? [] : [{ case_id: C, patient_id: o.casePatient ?? P, lifecycle: o.lifecycle ?? 'OPEN', lifecycle_version: 0 }] };
    if (/^INSERT INTO vip_clinical\.visits/.test(sql.trim())) { st.visits++; st.insert = p; return { rows: [{ visit_id: p[0], recorded_at: new Date(0) }] }; }
    if (/^INSERT INTO vip_clinical\.visit_arrivals/.test(sql.trim())) { st.used = true; return { rows: [] }; }
    if (/^INSERT INTO vip_clinical\.operation_receipts/.test(sql.trim())) { st.receipts.push({ actor_id: 'a1', operation_id: p[1], operation_kind: 'VISIT_START', meaning_fingerprint: p[2], case_id: p[3], visit_id: p[4], committed_result: JSON.parse(p[6]) }); return { rows: [] }; } } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'a1' };
  const auth = { withAuthorized: async (_t, op, _c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'a1', doctor_id: 'd', mode: 'LIMITED', capabilities: caps }, grantor: { actor_role: 'DOCTOR', actor_id: 'd', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerVisitStartRoutes(scope, { auth, cookieToken: () => 't' });
  return { st, call: b => handler({ headers: {}, body: b }) };
}
const body = (x = {}) => ({ operationId: O, caseId: C, arrivalId: AR, ...x });
const code = p => p.then(() => 200, e => e.statusCode ?? 500);
test('Doctor starts a Visit from an arrival; grade and words come from the arrival; executor is the actor; replay is idempotent', async () => {
  const h = harness('Doctor', []);
  const a = await h.call(body()); assert.equal(a.status, 'COMMITTED');
  assert.equal(a.result.arrivalCondition, 'Moderately Unwell'); assert.equal(a.result.encounterStatus, 'AWAITING_DOCTOR'); assert.equal(a.result.startedBy, 'a1');
  assert.equal(h.st.insert[3], 'a1'); assert.equal(h.st.insert[4], 'Moderately Unwell');
  assert.deepEqual((await h.call(body())).result, a.result); assert.equal(h.st.visits, 1);
  assert.equal(await code(h.call(body({ caseId: 'a6000000-0000-4600-8600-0000000000c2' }))), 409);
});
test('Nurse needs an explicit VISIT_START grant; ARRIVAL and PATIENT_DATA_RECORDING alone do not start a Visit', async () => {
  for (const caps of [[], ['ARRIVAL'], ['PATIENT_DATA_RECORDING'], ['ARRIVAL', 'PATIENT_DATA_RECORDING', 'EXIT', 'DOCTOR_NOTIFICATION']]) {
    const h = harness('Nurse', caps); assert.equal(await code(h.call(body())), 403, caps.join()); assert.equal(h.st.visits, 0);
  }
  assert.equal((await harness('Nurse', ['VISIT_START']).call(body())).status, 'COMMITTED');
  assert.equal(await code(harness('Nurse', ['VISIT_START'], { noDelegation: true }).call(body())), 403);
});
test('refused with nothing written: no open day, arrival from another day, unknown arrival or case, completed case, other patient, arrival already used', async () => {
  for (const [o, c] of [[{ days: [] }, 409], [{ arrivalDay: 'OLD' }, 409], [{ noArrival: true }, 404], [{ noCase: true }, 404], [{ lifecycle: 'COMPLETED' }, 409], [{ casePatient: 'a6000000-0000-4600-8600-0000000000b2' }, 409], [{ used: true }, 409], [{ dayVisit: true }, 409]]) {
    const h = harness('Doctor', [], o); assert.equal(await code(h.call(body())), c, JSON.stringify(o)); assert.equal(h.st.visits, 0);
  }
});
test('strict input: extra clinical fields, bad ids, missing fields', async () => {
  const h = harness('Doctor', []);
  for (const b of [{ ...body(), diagnosis: 'x' }, { ...body(), visitType: 'x' }, body({ caseId: 'bad' }), null, (({ arrivalId, ...r }) => r)(body())]) assert.equal(await code(h.call(b)), 400);
  assert.equal(h.st.visits, 0);
});
test('pending and open-case reads are Doctor-only; a Nurse is refused even with every capability', async () => {
  const { registerPendingRoute } = require('./arrival-routes');
  for (const [op, role] of [['ARRIVAL_PENDING_READ', 'Nurse'], ['CASE_LIST_READ', 'Nurse']]) {
    const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'a1' };
    const ctx = { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'a1', doctor_id: 'd', mode: 'LIMITED', capabilities: ['ARRIVAL', 'VISIT_START', 'PATIENT_DATA_RECORDING', 'EXIT', 'DOCTOR_NOTIFICATION'] }, grantor: { actor_role: 'DOCTOR', actor_id: 'd', lifecycle_state: 'ACTIVE' } };
    assert.throws(() => authorize(actor, op, ctx), e => e.statusCode === 403);
    assert.doesNotThrow(() => authorize({ ...actor, role: 'Doctor' }, op, ctx));
  }
});
test('same Case and Clinic Day continues the existing Visit: a second start under a new operation and arrival is refused 409; one Visit is written', async () => {
  const h = harness('Doctor', []); assert.equal((await h.call(body())).status, 'COMMITTED');
  assert.equal(await code(h.call(body({ operationId: 'a6000000-0000-4600-8600-0000000000d2' }))), 409); assert.equal(h.st.visits, 1);
});

test('an EXITED Visit without an authorized prescription releases the day slot, so a replacement Visit starts; one that holds the slot still refuses', async () => {
  // The read model carries blocksReplacement so the screen can offer the replacement without guessing.
  const free = harness('Doctor', [], { dayVisit: true, dayVisitBlocks: false });
  const r = await free.call(body());
  assert.equal(r.status, 'COMMITTED'); assert.equal(free.st.visits, 1); assert.equal(r.result.encounterStatus, 'AWAITING_DOCTOR');
  // Held slot (a live Visit, or an Exit that carries an authorized prescription) still refuses with nothing written.
  const held = harness('Doctor', [], { dayVisit: true, dayVisitBlocks: true });
  assert.equal(await code(held.call(body())), 409); assert.equal(held.st.visits, 0);
});
