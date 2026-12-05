'use strict';
// Route-level tests for the Doctor-only prescription routes: role gate, strict input, temporal gate matrix, replay, reminder shape.
// The client is a fake that answers by SQL shape: this proves route logic, not PostgreSQL behavior (the e2e-rx*.cjs scripts cover that on a real engine).
const test = require('node:test'); const assert = require('node:assert/strict');
const { registerPrescriptionRoutes } = require('./prescription-routes'); const { authorize } = require('../auth/authorization');
const V = 'a7000000-0000-4700-8700-000000000001', O = 'a7000000-0000-4700-8700-000000000002', O2 = 'a7000000-0000-4700-8700-000000000003';
const PHRASE = 'I reviewed the changes and confirm this exceptional correction after the edit period';
function harness(role, o = {}) {
  const h = {}; const scope = { get: (u, ...a) => { h['GET ' + u] = a.at(-1); }, post: (u, ...a) => { h['POST ' + u] = a.at(-1); } };
  const st = { queries: 0, writes: [], writeArgs: [], ops: [] };
  const client = { query: async (sql, p) => {
    st.queries++; const s = sql.trim();
    if (/FROM vip_clinical\.prescription_operations/.test(s)) return { rows: st.ops.filter(r => r.operation_id === p[1]) };
    if (/FROM vip_clinical\.visits v JOIN vip_clinical\.cases c.*FOR UPDATE OF v/s.test(s)) return { rows: o.visit === null ? [] : [{ visit_id: V, clinic_day_id: 'CD', patient_id: 'P', encounter_status: 'WITH_DOCTOR', day_status: 'OPEN', in_window: false, ...o.visit }] };
    if (/LEFT JOIN vip_clinical\.prescription_authorizations a ON a\.prescription_id=p\.prescription_id\s+WHERE p\.visit_id=\$1 ORDER BY p\.version DESC/.test(s)) return { rows: o.newVersionCur ? [o.newVersionCur] : [] };
    if (/prescription_authorizations a ON a\.prescription_id=p\.prescription_id\s+WHERE p\.visit_id=\$1 ORDER BY p\.version\s*$/.test(s)) return { rows: o.readRows ?? [] };
    if (/FROM vip_clinical\.prescriptions WHERE visit_id=\$1 ORDER BY version DESC/.test(s)) return { rows: o.rx ? [o.rx] : [] };
    if (/FROM vip_clinical\.prescription_authorizations WHERE prescription_id/.test(s)) return { rows: o.authorized ? [{ '?column?': 1 }] : [] };
    if (/clock_timestamp\(\) AS t/.test(s)) return { rows: [{ t: new Date(0) }] };
    if (/^INSERT INTO vip_clinical\.prescription_operations/.test(s)) { st.ops.push({ operation_id: p[1], operation_kind: p[2], meaning_fingerprint: p[3], committed_result: JSON.parse(p[4]) }); return { rows: [] }; }
    if (/FROM public\.patients WHERE patient_id=\$1 FOR SHARE/.test(s)) return { rows: o.patient ? [o.patient] : [] };
    if (/^(INSERT|UPDATE)/.test(s)) { st.writes.push(s.split(/\s+/).slice(0, 3).join(' ')); st.writeArgs.push({ sql: s, p }); return { rows: [] }; }
    if (/FROM vip_clinical\.prescriptions p JOIN vip_clinical\.visits v.*d\.status='CLOSED' AND d\.closed_at IS NOT NULL/s.test(s)) return { rows: o.pending ?? [] };
    if (/count\(\*\)::int AS n/.test(s)) return { rows: [{ n: o.initial ?? 0 }] };
    if (/FROM vip_clinical\.visits v JOIN public\.clinic_days d ON d\.clinic_day_id=v\.clinic_day_id WHERE v\.visit_id=\$1/.test(s)) return { rows: o.day ? [o.day] : [] };
    return { rows: [] }; } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'a1' };
  const allCaps = ['FULL', 'PATIENT_DATA_RECORDING', 'ARRIVAL', 'VISIT_START', 'OPERATIONAL_VIEW', 'VISIT_EXIT', 'PATIENT_PERSONAL_EDIT'];
  const auth = { withAuthorized: async (_t, op, _c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'a1', doctor_id: 'd', mode: 'LIMITED', capabilities: allCaps }, grantor: { actor_role: 'DOCTOR', actor_id: 'd', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerPrescriptionRoutes(scope, { auth, cookieToken: () => 't' });
  return { st, call: (route, body, params) => h[route]({ headers: {}, body, params }) };
}
const code = p => p.then(() => 200, e => e.statusCode ?? 500);
const med = { items: [{ medication: 'Paracetamol' }] };
const draftBody = (x = {}) => ({ operationId: O, visitId: V, prescription: med, ...x });
const ROUTES = [['POST /visits/prescription/draft', draftBody()], ['POST /visits/prescription/authorize', { operationId: O, visitId: V, expectedVersion: 1, expectedRevision: 1, confirm: true }],
  ['POST /visits/prescription/new-version', { operationId: O, visitId: V, expectedVersion: 1, prescription: med }],
  ['POST /visits/prescription/new-version-exception', { operationId: O, visitId: V, expectedVersion: 1, prescription: med, reason: 'r', necessity: 'n', acknowledgement: PHRASE }],
  ['POST /visits/prescription/continue-exception', { operationId: O, visitId: V, expectedVersion: 2, expectedRevision: 1, reason: 'r', necessity: 'n', acknowledgement: PHRASE }],
  ['GET /visits/:visitId/prescription', undefined], ['GET /visits/prescription/pending-corrections', undefined]];

test('every prescription route, including the reminder list, refuses a Nurse holding every grant, before any query', async () => {
  for (const [route, body] of ROUTES) {
    const h = harness('Nurse'); assert.equal(await code(h.call(route, body, { visitId: V })), 403, route); assert.equal(h.st.queries, 0, route);
  }
});
test('draft input is strict: extra keys, missing parts, bad ids, malformed medications, oversize text, half an expected pair', async () => {
  const h = harness('Doctor');
  const bad = [draftBody({ extra: 1 }), (({ prescription, ...r }) => r)(draftBody()), draftBody({ visitId: 'nope' }), draftBody({ operationId: 'nope' }), draftBody({ expectedVersion: 1 }), draftBody({ expectedRevision: 1 }),
    draftBody({ expectedVersion: 0, expectedRevision: 1 }), draftBody({ prescription: {} }), draftBody({ prescription: { items: [] } }), draftBody({ prescription: { items: [{ dose: '1' }] } }),
    draftBody({ prescription: { items: [{ medication: '  ' }] } }), draftBody({ prescription: { items: [{ medication: 'x', brand: 'y' }] } }), draftBody({ prescription: { items: [{ medication: 'x'.repeat(4001) }] } }),
    draftBody({ prescription: { items: [{ medication: 'a\0b' }] } }), draftBody({ prescription: { items: Array.from({ length: 51 }, () => ({ medication: 'x' })) } }), draftBody({ prescription: { counseling: 5 } }),
    draftBody({ prescription: { diagnosis: 'x', items: med.items } }), draftBody({ prescription: null }), null];
  for (const b of bad) assert.equal(await code(h.call('POST /visits/prescription/draft', b)), 400);
  assert.equal(h.st.queries, 0); assert.deepEqual(h.st.writes, []);
});
test('authorize, new-version and continue-exception inputs are strict: confirm must be literally true, exact key sets, ranges, exact typed sentence', async () => {
  const h = harness('Doctor'), A = 'POST /visits/prescription/authorize', N = 'POST /visits/prescription/new-version', X = 'POST /visits/prescription/new-version-exception', C = 'POST /visits/prescription/continue-exception';
  const a = { operationId: O, visitId: V, expectedVersion: 1, expectedRevision: 1, confirm: true };
  for (const b of [{ ...a, confirm: 'true' }, { ...a, confirm: false }, { ...a, extra: 1 }, (({ confirm, ...r }) => r)(a), { ...a, expectedRevision: 0 }, { ...a, expectedVersion: 1.5 }]) assert.equal(await code(h.call(A, b)), 400);
  const n = { operationId: O, visitId: V, expectedVersion: 1, prescription: med };
  for (const b of [{ ...n, reason: 'r' }, { ...n, expectedVersion: 0 }, { ...n, prescription: {} }]) assert.equal(await code(h.call(N, b)), 400);
  const x = { ...n, reason: 'r', necessity: 'n', acknowledgement: PHRASE };
  for (const b of [n, { ...x, acknowledgement: 'ok' }, { ...x, acknowledgement: '' }, { ...x, reason: '   ' }, { ...x, necessity: undefined }, { ...x, extra: 1 }]) assert.equal(await code(h.call(X, b)), 400);
  const c = { operationId: O, visitId: V, expectedVersion: 2, expectedRevision: 1, reason: 'r', necessity: 'n', acknowledgement: PHRASE };
  for (const b of [{ ...c, expectedVersion: 1 }, { ...c, acknowledgement: 'I agree' }, { ...c, reason: '' }, { ...c, extra: 1 }, { ...c, expectedRevision: 0 }]) assert.equal(await code(h.call(C, b)), 400);
  assert.equal(h.st.queries, 0);
});
test('the first prescription needs WITH_DOCTOR on the OPEN day; any other visit or day state is refused with nothing written', async () => {
  for (const [visit, c] of [[{}, 200], [{ encounter_status: 'EXITED' }, 409], [{ encounter_status: 'AWAITING_DOCTOR' }, 409], [{ day_status: 'CLOSED', in_window: true }, 409], [{ day_status: 'CLOSED', in_window: false }, 409]]) {
    const h = harness('Doctor', { visit }); assert.equal(await code(h.call('POST /visits/prescription/draft', draftBody())), c, JSON.stringify(visit)); assert.equal(h.st.writes.length > 0, c === 200);
  }
  assert.equal(await code(harness('Doctor', { visit: null }).call('POST /visits/prescription/draft', draftBody())), 404);
});
test('a pending correction keeps the path it was created on: normal inside 72h, exceptional after; each is refused on the other path', async () => {
  const rx = (necessity, extra = {}) => ({ prescription_id: 'rx', version: 2, revision: 3, exception_necessity: necessity, ...extra });
  const body = draftBody({ expectedVersion: 2, expectedRevision: 3 });
  const cases = [
    [{ encounter_status: 'EXITED', day_status: 'CLOSED', in_window: true }, rx(null), 200], [{ encounter_status: 'EXITED', day_status: 'CLOSED', in_window: false }, rx(null), 409],
    [{ encounter_status: 'EXITED', day_status: 'CLOSED', in_window: false }, rx('needed'), 200], [{ encounter_status: 'EXITED', day_status: 'CLOSED', in_window: true }, rx('needed'), 409],
    [{ encounter_status: 'EXITED', day_status: 'OPEN' }, rx('needed'), 409], [{ encounter_status: 'AWAITING_DOCTOR', day_status: 'OPEN' }, rx(null), 409]];
  for (const [visit, r, c] of cases) { const h = harness('Doctor', { visit, rx: r }); assert.equal(await code(h.call('POST /visits/prescription/draft', body)), c, JSON.stringify([visit, r.exception_necessity])); }
  const stale = harness('Doctor', { visit: { day_status: 'OPEN' }, rx: rx(null) });
  assert.equal(await code(stale.call('POST /visits/prescription/draft', draftBody({ expectedVersion: 2, expectedRevision: 2 }))), 409);
  const locked = harness('Doctor', { visit: { day_status: 'OPEN' }, rx: rx(null), authorized: true });
  assert.equal(await code(locked.call('POST /visits/prescription/draft', body)), 409);
});
test('new-version routes are separated by the 72h boundary and need an authorized latest version with different content', async () => {
  const cur = { prescription_id: 'rx', version: 1, a_content: med };
  const n = { operationId: O, visitId: V, expectedVersion: 1, prescription: { items: [{ medication: 'Ibuprofen' }] } }, x = { ...n, reason: 'r', necessity: 'n', acknowledgement: PHRASE };
  const N = 'POST /visits/prescription/new-version', X = 'POST /visits/prescription/new-version-exception';
  const ok = vis => harness('Doctor', { visit: { encounter_status: 'EXITED', ...vis }, newVersionCur: cur });
  assert.equal(await code(ok({ day_status: 'CLOSED', in_window: true }).call(N, n)), 200);
  assert.equal(await code(ok({ day_status: 'CLOSED', in_window: false }).call(N, n)), 409);
  assert.equal(await code(ok({ day_status: 'CLOSED', in_window: false }).call(X, x)), 200);
  assert.equal(await code(ok({ day_status: 'CLOSED', in_window: true }).call(X, x)), 409);
  assert.equal(await code(ok({ day_status: 'OPEN' }).call(X, x)), 409);
  assert.equal(await code(ok({ day_status: 'OPEN' }).call(N, { ...n, prescription: med })), 400, 'identical to the authorized content');
  assert.equal(await code(harness('Doctor', { visit: { day_status: 'OPEN' }, newVersionCur: { ...cur, a_content: null } }).call(N, n)), 409, 'latest version is not authorized');
  assert.equal(await code(harness('Doctor', { visit: { day_status: 'OPEN' }, newVersionCur: { ...cur, version: 2 } }).call(N, n)), 409, 'stale expected version');
  assert.equal(await code(harness('Doctor', { visit: { day_status: 'OPEN' } }).call(N, n)), 409, 'no prescription yet');
});
test('continue-exception only continues an unauthorized version 2+ draft after the period, once, with matching version and revision', async () => {
  const C = 'POST /visits/prescription/continue-exception', b = { operationId: O, visitId: V, expectedVersion: 2, expectedRevision: 4, reason: 'r', necessity: 'n', acknowledgement: PHRASE };
  const exp = { encounter_status: 'EXITED', day_status: 'CLOSED', in_window: false }, rx = { prescription_id: 'rx', version: 2, revision: 4, exception_necessity: null };
  const good = await harness('Doctor', { visit: exp, rx }).call(C, b); assert.equal(good.result.revision, 5); assert.equal(good.result.status, 'DRAFT');
  for (const [o, label] of [[{ visit: { ...exp, in_window: true }, rx }, 'inside 72h'], [{ visit: { ...exp, day_status: 'OPEN' }, rx }, 'open day'], [{ visit: { ...exp, encounter_status: 'AWAITING_DOCTOR' }, rx }, 'not with doctor/exited'],
    [{ visit: exp, rx: { ...rx, version: 1 } }, 'initial draft'], [{ visit: exp, rx: { ...rx, exception_necessity: 'already' } }, 'already continued'], [{ visit: exp, rx: { ...rx, revision: 9 } }, 'stale revision'],
    [{ visit: exp, rx, authorized: true }, 'already authorized'], [{ visit: exp }, 'no prescription']]) {
    const h = harness('Doctor', o); assert.equal(await code(h.call(C, b)), 409, label); assert.deepEqual(h.st.writes, [], label);
  }
});
test('the same operation id replays the stored result without a second write; the same id with different content is refused', async () => {
  const h = harness('Doctor', { visit: {} });
  const a = await h.call('POST /visits/prescription/draft', draftBody()); const writes = h.st.writes.length;
  const b = await h.call('POST /visits/prescription/draft', draftBody()); assert.deepEqual(b.result, a.result); assert.equal(h.st.writes.length, writes);
  assert.equal(await code(h.call('POST /visits/prescription/draft', draftBody({ prescription: { items: [{ medication: 'Other' }] } }))), 409);
  const c = await h.call('POST /visits/prescription/draft', draftBody({ operationId: O2 })); assert.equal(c.status, 'COMMITTED'); assert.notEqual(c.result.prescriptionId, undefined);
});
test('the reminder list answers with exactly the documented keys, ISO times and an initial-draft count; it holds no write and no action fields', async () => {
  const row = { visit_id: V, patient_id: 'P', clinic_patient_number: 'CPN-1', problem_summary: 'cough', working_date: '2026-11-20', version: 2, exception_started: false, expired_at: new Date('2026-11-24T17:54:00Z') };
  const h = harness('Doctor', { pending: [row], initial: 3 });
  const r = await h.call('GET /visits/prescription/pending-corrections');
  assert.deepEqual(Object.keys(r).sort(), ['initialDraftsNotCovered', 'pendingCorrections']); assert.equal(r.initialDraftsNotCovered, 3);
  assert.deepEqual(Object.keys(r.pendingCorrections[0]).sort(), ['caseSummary', 'exceptionStarted', 'expiredAt', 'patientId', 'patientNumber', 'version', 'visitId', 'workingDate']);
  assert.equal(r.pendingCorrections[0].expiredAt, '2026-11-24T17:54:00.000Z'); assert.deepEqual(h.st.writes, []);
  const empty = await harness('Doctor').call('GET /visits/prescription/pending-corrections'); assert.deepEqual(empty, { pendingCorrections: [], initialDraftsNotCovered: 0 });
});
test('reading a prescription: bad id is 404, unknown visit is 404, and editPeriod comes from the day state', async () => {
  assert.equal(await code(harness('Doctor').call('GET /visits/:visitId/prescription', undefined, { visitId: 'nope' })), 404);
  assert.equal(await code(harness('Doctor').call('GET /visits/:visitId/prescription', undefined, { visitId: V })), 404);
  const draft = [{ prescription_id: 'rx', version: 1, based_on_version: null, revision: 1, content: med, updated_at: new Date(0), exception_reason: null, exception_necessity: null, authorized_by: null }];
  for (const [day, want] of [[{ status: 'OPEN', in_window: false }, 'OPEN'], [{ status: 'CLOSED', in_window: true }, 'WITHIN_72H'], [{ status: 'CLOSED', in_window: false }, 'EXPIRED']]) {
    const r = await harness('Doctor', { readRows: draft, day }).call('GET /visits/:visitId/prescription', undefined, { visitId: V });
    assert.equal(r.editPeriod, want); assert.equal(r.status, 'DRAFT'); assert.deepEqual(r.history, []);
  }
});
test('authorization needs at least one medication with name, dose, frequency and duration; an incomplete draft is refused with nothing written, while saving a draft stays allowed', async () => {
  const A = 'POST /visits/prescription/authorize', body = { operationId: O, visitId: V, expectedVersion: 1, expectedRevision: 1, confirm: true };
  const full = { medication: 'M', dose: 'd', frequency: 'f', duration: 'u' };
  const bad = [['no items', {}], ['empty items', { items: [] }], ['name only', { items: [{ medication: 'M' }] }], ['missing dose', { items: [{ ...full, dose: undefined }] }], ['missing frequency', { items: [{ ...full, frequency: undefined }] }],
    ['missing duration', { items: [{ ...full, duration: undefined }] }], ['blank dose', { items: [{ ...full, dose: '   ' }] }], ['non-string duration', { items: [{ ...full, duration: 7 }] }], ['second item incomplete', { items: [full, { medication: 'N', dose: 'd' }] }], ['only route and notes', { items: [{ medication: 'M', route: 'r', notes: 'n' }] }]];
  for (const [name, content] of bad) {
    const h = harness('Doctor', { visit: {}, rx: { prescription_id: 'rx', version: 1, revision: 1, content } });
    assert.equal(await code(h.call(A, body)), 400, name); assert.equal(h.st.writes.length, 0, name + ' wrote'); assert.equal(h.st.ops.length, 0, name + ' recorded an operation');
  }
  const ok = harness('Doctor', { visit: {}, rx: { prescription_id: 'rx', version: 1, revision: 1, content: { items: [{ ...full, route: 'r' }, { ...full, medication: 'N' }] } } });
  assert.notEqual(await code(ok.call(A, body)), 400, 'four fields present passes the content check (route and notes stay optional)');
  const d = harness('Doctor', { visit: {} }); assert.equal(await code(d.call('POST /visits/prescription/draft', draftBody({ prescription: { items: [{ medication: 'Only a name' }] } }))), 200, 'draft with only a name still saves');
});

// Owner decision, Dec 5 (relayed by the main agent): the certified printed sheet carries the physician
// name, role, authorization time and that version's fingerprint, and no signature, credentials or licence
// line. The optional redFlags key is part of the version content, so it is versioned and fingerprinted.
test('red-flag warnings are version content: accepted, trimmed, dropped when blank, refused when not text', async () => {
  const body = rf => draftBody({ prescription: { items: [{ medication: 'x' }], redFlags: rf } });
  const h = harness('Doctor');
  assert.equal(await code(h.call('POST /visits/prescription/draft', body('  اتصل فورًا لو ظهر طفح  '))), 200);
  const ins = h.st.writeArgs.find(w => /^INSERT INTO vip_clinical\.prescriptions/.test(w.sql));
  assert.deepEqual(JSON.parse(ins.p[2]), { items: [{ medication: 'x' }], redFlags: 'اتصل فورًا لو ظهر طفح' });
  const blank = harness('Doctor');
  assert.equal(await code(blank.call('POST /visits/prescription/draft', body('   '))), 200);
  assert.deepEqual(JSON.parse(blank.st.writeArgs.find(w => /^INSERT INTO vip_clinical\.prescriptions/.test(w.sql)).p[2]), { items: [{ medication: 'x' }] }, 'a blank red-flag field is not stored as an empty string');
  const bad = harness('Doctor');
  for (const rf of [5, {}, ['x'], null, 'a\0b', 'x'.repeat(4001)]) assert.equal(await code(bad.call('POST /visits/prescription/draft', body(rf))), 400, JSON.stringify(rf));
  assert.equal(bad.st.queries, 0, 'refused before any query');
});
test('the authorization fingerprint covers the red-flag warnings, so two versions that differ only there are different records', async () => {
  const A = 'POST /visits/prescription/authorize', body = { operationId: O, visitId: V, expectedVersion: 1, expectedRevision: 1, confirm: true };
  const full = { medication: 'M', dose: 'd', frequency: 'f', duration: 'u' };
  const patient = { patient_id: 'P', clinic_patient_number: 'CPN-1', name: 'N', date_of_birth: '1990-02-01', profession: 'x', phone: '1', gender: 'Male' };
  const run = async redFlags => {
    const h = harness('Doctor', { visit: {}, patient, rx: { prescription_id: 'rx', version: 1, revision: 1, content: { items: [full], ...(redFlags ? { redFlags } : {}) } } });
    assert.equal(await code(h.call(A, body)), 200);
    const w = h.st.writeArgs.find(x => /INSERT INTO vip_clinical\.prescription_authorizations/.test(x.sql));
    return { fp: w.p[5], content: JSON.parse(w.p[4]) };
  };
  const a = await run('طفح أو تورم'), b = await run('طفح أو تورم'), c = await run('ألم شديد في الصدر'), d = await run(null);
  assert.match(a.fp, /^[0-9a-f]{64}$/);
  assert.deepEqual(a.content, { items: [full], redFlags: 'طفح أو تورم' }, 'the authorized content keeps the red-flag warnings');
  assert.equal(a.fp, b.fp, 'same content, same fingerprint');
  assert.notEqual(a.fp, c.fp, 'a different red-flag warning is a different authorized record');
  assert.notEqual(a.fp, d.fp, 'adding red-flag warnings changes the fingerprint');
});
