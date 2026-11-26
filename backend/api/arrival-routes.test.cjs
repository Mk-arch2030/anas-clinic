'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { registerArrivalRoutes } = require('./arrival-routes'); const { authorize } = require('../auth/authorization');
const P = 'a6000000-0000-4600-8600-000000000002', O = 'a6000000-0000-4600-8600-000000000003', O2 = 'a6000000-0000-4600-8600-000000000004';
function harness(role, caps, o = {}) {
  let handler; const scope = { get: () => {}, post: (u, ...a) => { if (u === '/arrivals') handler = a.at(-1); } };
  const st = { rows: [], writes: 0 };
  const client = { query: async (sql, p) => {
    if (/FROM vip_auth\.delegations/.test(sql)) return { rows: o.noDelegation ? [] : [{ capabilities: caps }] };
    if (/FROM vip_clinical\.arrivals/.test(sql)) return { rows: st.rows.filter(r => r.recorded_by === 'a1' && r.operation_id === p[1]) };
    if (/FROM public\.clinic_days/.test(sql)) return { rows: o.days ?? [{ clinic_day_id: 'CD-2026-11-25-ab12' }] };
    if (/FROM public\.patients/.test(sql)) return { rows: o.noPatient ? [] : [{ patient_id: P }] };
    if (/^INSERT/.test(sql.trim())) { st.writes++; const r = { arrival_id: p[0], patient_id: p[1], clinic_day_id: p[2], recorded_by: p[3], recorded_at: new Date(0), arrival_condition: p[4], patient_words: p[5], operation_id: p[6], meaning_fingerprint: p[7] }; st.rows.push(r); return { rows: [r] }; } } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'a1' };
  const auth = { withAuthorized: async (_t, op, _c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'a1', doctor_id: 'd', mode: 'LIMITED', capabilities: caps }, grantor: { actor_role: 'DOCTOR', actor_id: 'd', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerArrivalRoutes(scope, { auth, cookieToken: () => 't' });
  return { st, call: body => handler({ headers: {}, body }) };
}
const body = (x = {}) => ({ operationId: O, patientId: P, arrivalCondition: 'Moderately Unwell', patientWords: 'جاي بصداع', ...x });
const code = p => p.then(() => 200, e => e.statusCode ?? 500);
test('Doctor records an arrival in the open day; same operation replays without a second row', async () => {
  const h = harness('Doctor', []);
  const a = await h.call(body()); assert.equal(a.status, 'COMMITTED'); assert.equal(a.result.arrivalCondition, 'Moderately Unwell'); assert.equal(a.result.clinicDayId, 'CD-2026-11-25-ab12');
  const b = await h.call(body()); assert.deepEqual(b.result, a.result); assert.equal(h.st.writes, 1);
  assert.equal(await code(h.call(body({ patientWords: 'different' }))), 409);
});
test('Nurse needs BOTH ARRIVAL and PATIENT_DATA_RECORDING; neither implies the other nor VISIT_START', async () => {
  for (const caps of [[], ['ARRIVAL'], ['PATIENT_DATA_RECORDING'], ['VISIT_START'], ['VISIT_START', 'PATIENT_DATA_RECORDING']]) {
    const h = harness('Nurse', caps); assert.equal(await code(h.call(body())), 403, caps.join()); assert.equal(h.st.writes, 0);
  }
  const ok = harness('Nurse', ['ARRIVAL', 'PATIENT_DATA_RECORDING']); assert.equal((await ok.call(body())).status, 'COMMITTED');
  assert.equal(await code(harness('Nurse', ['ARRIVAL', 'PATIENT_DATA_RECORDING'], { noDelegation: true }).call(body())), 403);
});
test('no open day, two open days, unknown patient are refused; nothing written', async () => {
  for (const [o, c] of [[{ days: [] }, 409], [{ days: [{ clinic_day_id: 'a' }, { clinic_day_id: 'b' }] }, 409], [{ noPatient: true }, 404]]) {
    const h = harness('Doctor', [], o); assert.equal(await code(h.call(body({ operationId: O2 }))), c); assert.equal(h.st.writes, 0);
  }
});
test('input is strict: unknown grade, blank words, extra clinical fields, bad ids', async () => {
  const h = harness('Doctor', []);
  for (const b of [body({ arrivalCondition: 'Critical' }), body({ patientWords: '  ' }), body({ patientWords: 'x'.repeat(4001) }), { ...body(), diagnosis: 'x' }, body({ patientId: 'bad' }), body({ operationId: 'bad' }), null, (({ patientWords, ...r }) => r)(body())])
    assert.equal(await code(h.call(b)), 400);
  assert.equal(h.st.writes, 0);
});
