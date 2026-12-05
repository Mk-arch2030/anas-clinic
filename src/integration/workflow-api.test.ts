import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePendingCorrections, parsePastVisits, parseArrival, parseEncounterStarted, parseOpCases, parseOpPatients, parseOpPending, parseOpCounter, parseOpenCases, parsePending, parseStarted } from './workflow-api';
const U = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
test('Doctor parsers accept exactly the contract and reject extra keys, bad grades and bad ids', () => {
  const a = { arrivalId: U(1), patientId: U(2), clinicDayId: 'D', arrivalCondition: 'Normal', patientWords: 'w', recordedAt: 't' };
  assert.equal(parseArrival({ status: 'COMMITTED', result: a }).arrivalCondition, 'Normal');
  assert.throws(() => parseArrival({ status: 'COMMITTED', result: { ...a, extra: 1 } }));
  assert.throws(() => parseArrival({ status: 'COMMITTED', result: { ...a, arrivalCondition: 'Fine' } }));
  assert.throws(() => parseArrival({ status: 'COMMITTED', result: { ...a, arrivalId: 'x' } }));
  const p = { arrivalId: U(1), patientId: U(2), patientName: 'n', patientNumber: 'CPN-1', arrivalCondition: 'Severely Unwell', patientWords: 'w', recordedAt: 't' };
  assert.equal(parsePending({ arrivals: [p] })[0].patientNumber, 'CPN-1');
  assert.throws(() => parsePending({ arrivals: [{ ...p, age: 3 }] }));
  const c = { caseId: U(3), problemSummary: 's', createdAt: 't', visitToday: null };
  assert.equal(parseOpenCases({ cases: [c] })[0].visitToday, null);
  const v = { visitId: U(4), encounterStatus: 'AWAITING_DOCTOR', blocksReplacement: true, startedBy: U(5), arrivalCondition: 'Normal', patientWords: 'w', startedAt: 't' };
  assert.equal(parseOpenCases({ cases: [{ ...c, visitToday: v }] })[0].visitToday?.visitId, U(4));
  assert.throws(() => parseOpenCases({ cases: [{ ...c, visitToday: { ...v, encounterStatus: 'BOGUS' } }] }));
  assert.equal(parseOpenCases({ cases: [{ ...c, visitToday: { ...v, encounterStatus: 'WITH_DOCTOR' } }] })[0].visitToday?.encounterStatus, 'WITH_DOCTOR');
  // blocksReplacement is part of the contract: a Visit that exited without an authorized prescription carries false.
  assert.equal(parseOpenCases({ cases: [{ ...c, visitToday: { ...v, encounterStatus: 'EXITED', blocksReplacement: false } }] })[0].visitToday?.blocksReplacement, false);
  const { blocksReplacement: _omit, ...noFlag } = v;
  assert.throws(() => parseOpenCases({ cases: [{ ...c, visitToday: noFlag }] }));
  const e = { visitId: U(4), caseId: U(3), clinicDayId: 'D', encounterStatus: 'WITH_DOCTOR', startedBy: U(5), startedAt: 't' };
  assert.equal(parseEncounterStarted({ status: 'COMMITTED', result: e }).encounterStatus, 'WITH_DOCTOR');
  assert.throws(() => parseEncounterStarted({ status: 'COMMITTED', result: { ...e, encounterStatus: 'AWAITING_DOCTOR' } }));
  assert.throws(() => parseEncounterStarted({ status: 'COMMITTED', result: { ...e, diagnosis: 'x' } }));
  assert.throws(() => parseOpenCases({ cases: [{ ...c, visitToday: { ...v, note: 'x' } }] }));
  assert.throws(() => parseStarted({ status: 'COMMITTED', result: {} }));
});
test('Nurse operational parsers accept only the approved fields (no age, phone, history, summaries)', () => {
  assert.equal(parseOpPatients({ patients: [{ patientId: U(1), name: 'n', patientNumber: 'CPN-1' }], hasMore: false }).patients.length, 1);
  assert.throws(() => parseOpPatients({ patients: [{ patientId: U(1), name: 'n', patientNumber: 'CPN-1', phone: '0' }], hasMore: false }));
  assert.equal(parseOpCases({ cases: [{ caseId: U(2), title: 't', openedAt: 'd' }] })[0].title, 't');
  assert.throws(() => parseOpCases({ cases: [{ caseId: U(2), title: 't', openedAt: 'd', visits: [] }] }));
  const p = { arrivalId: U(1), patientId: U(2), patientName: 'n', patientNumber: 'CPN-1', arrivalCondition: 'Normal', patientWords: 'w', recordedAt: '2026-12-04T10:00:00.000Z' };
  assert.equal(parseOpPending({ arrivals: [p] })[0].arrivalCondition, 'Normal');
  assert.throws(() => parseOpPending({ arrivals: [{ ...p, recordedBy: 'x' }] }));
  assert.throws(() => parseOpPending({ arrivals: [{ ...p, recordedAt: undefined }] }));
});
test('consultation parsers accept exactly the contract', async () => {
  const { parseConsultationSaved, parseSavedConsultation } = await import('./workflow-api');
  const r = { consultationId: U(1), visitId: U(2), caseId: U(3), clinicDayId: 'D', savedBy: U(4), savedAt: 't' };
  assert.equal(parseConsultationSaved({ status: 'COMMITTED', result: r }).consultationId, U(1));
  assert.throws(() => parseConsultationSaved({ status: 'COMMITTED', result: { ...r, extra: 1 } }));
  assert.throws(() => parseConsultationSaved({ status: 'COMMITTED', result: { ...r, visitId: 'x' } }));
  const g = { consultationId: U(1), visitId: U(2), savedBy: U(4), savedAt: 't', content: { complaint: 'c' }, editPeriod: 'OPEN', revisionNo: 2 };
  assert.equal(parseSavedConsultation(g).content.complaint, 'c');assert.equal(parseSavedConsultation(g).revisionNo, 2);
  assert.throws(() => parseSavedConsultation({ ...g, revisionNo: undefined }));assert.throws(() => parseSavedConsultation({ ...g, revisionNo: -1 }));
  assert.throws(() => parseSavedConsultation({ ...g, content: 'x' }));
  assert.throws(() => parseSavedConsultation({ ...g, extra: 1 }));
});

test('parsePastVisits accepts exactly the contract and rejects extra keys, bad periods and bad ids', () => {
  const r = { visitId: U(1), caseId: U(2), caseSummary: 's', workingDate: '2026-11-25', editPeriod: 'WITHIN_72H', hasConsultation: true, hasPrescription: false };
  assert.equal(parsePastVisits({ pastVisits: [r] })[0].editPeriod, 'WITHIN_72H');
  assert.equal(parsePastVisits({ pastVisits: [{ ...r, editPeriod: 'EXPIRED' }] })[0].editPeriod, 'EXPIRED');
  assert.deepEqual(parsePastVisits({ pastVisits: [] }), []);
  assert.throws(() => parsePastVisits({ pastVisits: [{ ...r, extra: 1 }] }));
  assert.throws(() => parsePastVisits({ pastVisits: [{ ...r, editPeriod: 'OPEN' }] }));
  assert.throws(() => parsePastVisits({ pastVisits: [{ ...r, visitId: 'x' }] }));
  assert.throws(() => parsePastVisits({ pastVisits: [{ ...r, hasConsultation: 'yes' }] }));
  assert.throws(() => parsePastVisits({ extra: 1, pastVisits: [] }));
});

test('parsePendingCorrections accepts exactly the contract', () => {
  const r = { visitId: U(1), patientId: U(2), patientNumber: 'CPN-1', caseSummary: 's', workingDate: '2026-11-20', version: 2, exceptionStarted: false, expiredAt: 't' };
  assert.equal(parsePendingCorrections({ pendingCorrections: [r], initialDraftsNotCovered: 1 }).initialDraftsNotCovered, 1);
  assert.deepEqual(parsePendingCorrections({ pendingCorrections: [], initialDraftsNotCovered: 0 }).rows, []);
  for (const bad of [{ ...r, version: 1 }, { ...r, extra: 1 }, { ...r, exceptionStarted: 'no' }, { ...r, patientId: 'x' }]) assert.throws(() => parsePendingCorrections({ pendingCorrections: [bad], initialDraftsNotCovered: 0 }));
  assert.throws(() => parsePendingCorrections({ pendingCorrections: [], initialDraftsNotCovered: -1 }));
  assert.throws(() => parsePendingCorrections({ pendingCorrections: [], initialDraftsNotCovered: 0, extra: 1 }));
});

test('C2: parseOpCounter accepts the exact shape and rejects extra keys, bad status and negative counts',()=>{
  const id='00000000-0000-4000-8000-000000000001';
  const ok={dayOpen:true,inExam:[{visitId:id,patientName:'A',patientNumber:'CPN-1',status:'WITH_DOCTOR'}],doneToday:0};
  assert.deepEqual(parseOpCounter(ok).inExam.length,1);
  assert.throws(()=>parseOpCounter({...ok,saved:true}));
  assert.throws(()=>parseOpCounter({...ok,doneToday:-1}));
  assert.throws(()=>parseOpCounter({...ok,inExam:[{...ok.inExam[0],status:'EXITED'}]}));
  assert.throws(()=>parseOpCounter({...ok,inExam:[{...ok.inExam[0],consultation:'x'}]}));
});

test('Stage C3: the Nurse registration call posts the five basic fields to /patients and reads a 201 back', async () => {
  const { createWorkflowApi } = await import('./workflow-api');
  const calls: { url: string; init: any }[] = [];
  const patient = { patient_id: '00000000-0000-4000-8000-000000000001', clinic_patient_number: 'CPN-1001', name: 'Real Patient',
    date_of_birth: '1985-04-12', profession: 'Teacher', phone: '0100', gender: 'Male', age: 40 };
  const fetcher = async (url: any, init: any) => { calls.push({ url: String(url), init });
    return new Response(JSON.stringify(patient), { status: 201, headers: { 'Content-Type': 'application/json' } }); };
  const api = createWorkflowApi('https://127.0.0.1:3443', fetcher as any);
  const saved = await api.registerPatient({ name: 'Real Patient', phone: '0100', profession: 'Teacher', gender: 'Male', dateOfBirth: '1985-04-12' }, 'A'.repeat(43));
  assert.equal(saved.clinicPatientNumber, 'CPN-1001');
  assert.equal(calls[0].url, '/patients');
  assert.equal(JSON.parse(calls[0].init.body).pastHistory, undefined);
  assert.equal(calls[0].init.headers['X-CSRF-Token'], 'A'.repeat(43));
  // The client refuses a bad body before it leaves the screen.
  await assert.rejects(api.registerPatient({ name: '', phone: '0100', profession: 'Teacher', gender: 'Male', dateOfBirth: '1985-04-12' }, 'A'.repeat(43)), (e: any) => e.kind === 'invalid');
  await assert.rejects(api.registerPatient({ name: 'x', phone: '0100', profession: 'Teacher', gender: 'Male', dateOfBirth: '2999-01-01' }, 'A'.repeat(43)), (e: any) => e.kind === 'invalid');
});
