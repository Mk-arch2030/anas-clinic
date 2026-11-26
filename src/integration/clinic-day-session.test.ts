import test from 'node:test';
import assert from 'node:assert/strict';
import { ConnectedPatientSession } from './connected-patient-session';
import { createProtectedClinicBoundary, clinicWorkingDate } from './clinic-boundary';
import { ApiFailure, parseClinicDay, type WebApi, type ServerSession, type ServerClinicDay } from './web-api-client';
const id = 'a6000000-0000-4600-8600-000000000001';
const doctor: ServerSession = { actorIdentityReference: id, role: 'Doctor', lifecycle: 'ACTIVE', csrf: 'A'.repeat(43) };
const day = (status: 'OPEN' | 'CLOSED'): ServerClinicDay => ({ id: 'CD-2026-11-25-ab12', workingDate: '2026-11-25', status, lifecycle: status === 'OPEN' ? 'WORKING' : 'CONCLUDED', counter: 0, openedAt: '2026-11-25T08:00:00.000Z' });
const settle = () => new Promise(r => setTimeout(r, 5));
function api(s: ServerSession, calls: string[], extra: Partial<WebApi> = {}): WebApi {
  return { session: async () => s, login: async () => {}, logout: async () => {}, retrieve: async () => { throw new Error('x'); }, register: async () => { throw new Error('x'); },
    clinicDay: async () => { calls.push('read'); return null; },
    openClinicDay: async (d, c) => { calls.push('open:' + d + ':' + c.length); return day('OPEN'); },
    closeClinicDay: async (i, c) => { calls.push('close:' + i + ':' + c.length); return day('CLOSED'); }, ...extra };
}
test('Doctor loads, opens and closes the Clinic Day through the protected boundary', async () => {
  const calls: string[] = []; const model = new ConnectedPatientSession(api(doctor, calls));
  const boundary = createProtectedClinicBoundary(model);
  await model.refresh(); boundary.getCurrentClinicDay(); await settle();
  assert.equal(boundary.getCurrentClinicDay(), null);
  await boundary.openNewClinicDay('Doctor');
  assert.equal(boundary.getCurrentClinicDay()?.status, 'OPEN');
  await boundary.closeClinicDay('Doctor');
  assert.equal(boundary.getCurrentClinicDay()?.status, 'CLOSED'); assert.equal(boundary.getCurrentClinicDay()?.closedBy, 'Doctor');
  assert.deepEqual(calls.map(c => c.split(':')[0]), ['read', 'open', 'close']); assert.ok(calls[1].endsWith(':43'));
});
test('Nurse session never reads or changes the Clinic Day', async () => {
  const calls: string[] = []; const model = new ConnectedPatientSession(api({ ...doctor, role: 'Nurse' }, calls));
  const boundary = createProtectedClinicBoundary(model);
  await model.refresh(); boundary.getCurrentClinicDay(); await settle();
  assert.equal(boundary.getCurrentClinicDay(), null);
  await assert.rejects(Promise.resolve().then(() => boundary.openNewClinicDay('Nurse')));
  await assert.rejects(Promise.resolve().then(() => boundary.closeClinicDay('Nurse')));
  assert.deepEqual(calls, []);
});
test('a failed change keeps the old day and reports a plain error', async () => {
  const calls: string[] = []; const model = new ConnectedPatientSession(api(doctor, calls, { clinicDay: async () => day('OPEN'), closeClinicDay: async () => { throw new ApiFailure(409, 'unavailable'); } }));
  const boundary = createProtectedClinicBoundary(model);
  await model.refresh(); boundary.getCurrentClinicDay(); await settle();
  await assert.rejects(Promise.resolve().then(() => boundary.closeClinicDay('Doctor')), /state changed/);
  assert.equal(boundary.getCurrentClinicDay()?.status, 'OPEN');
});
test('server day parser is strict', () => {
  assert.equal(parseClinicDay({ status: 'NONE' }), null);
  assert.throws(() => parseClinicDay({ ...day('OPEN'), id: 'bad' }));
  assert.throws(() => parseClinicDay({ ...day('OPEN'), status: 'PAUSED' }));
});
test('Doctor grants and revokes one explicit capability; Nurse cannot; nothing is granted by default', async () => {
  let del = { mode: 'LIMITED' as const, capabilities: [] as any[], version: 1 }; const csrfs: string[] = [];
  const mk = (s: ServerSession) => new ConnectedPatientSession(api(s, [], {
    nurseDelegation: async () => del,
    changeNurseGrant: async (a, c, v, csrf) => { csrfs.push(csrf); assert.equal(v, del.version); del = { ...del, capabilities: a === 'grant' ? [c] : [], version: v + 1 }; return del; } }));
  const model = mk(doctor); const b = createProtectedClinicBoundary(model); await model.refresh(); await settle();
  assert.equal(b.nurseGrants!.get(), null); await b.nurseGrants!.load();
  assert.deepEqual(b.nurseGrants!.get()?.capabilities, []);
  await b.nurseGrants!.change('grant', 'ARRIVAL'); assert.deepEqual(b.nurseGrants!.get()?.capabilities, ['ARRIVAL']);
  await b.nurseGrants!.change('revoke', 'ARRIVAL'); assert.equal(b.nurseGrants!.get()?.version, 3); assert.equal(csrfs.length, 2);
  const nurse = mk({ ...doctor, role: 'Nurse' }); const nb = createProtectedClinicBoundary(nurse); await nurse.refresh(); await settle();
  assert.equal(nb.nurseGrants!.get(), null);
  await assert.rejects(Promise.resolve().then(() => nb.nurseGrants!.load())); await assert.rejects(Promise.resolve().then(() => nb.nurseGrants!.change('grant', 'EXIT')));
  assert.equal(csrfs.length, 2);
});
test('delegation parser is strict', async () => {
  const { parseDelegation } = await import('./web-api-client');
  assert.throws(() => parseDelegation({ mode: 'LIMITED', capabilities: ['CASE_CREATE'], version: 1 }));
  assert.throws(() => parseDelegation({ mode: 'LIMITED', capabilities: [], version: 0 }));
  assert.equal(parseDelegation({ mode: 'LIMITED', capabilities: ['EXIT'], version: 2 }).version, 2);
});
test('working date follows the Cairo clinic calendar, not the device timezone', () => {
  assert.equal(clinicWorkingDate(new Date('2026-11-25T21:30:00Z')), '2026-11-25');
  assert.equal(clinicWorkingDate(new Date('2026-11-25T22:30:00Z')), '2026-11-26');
  assert.equal(clinicWorkingDate(new Date('2026-06-30T21:30:00Z')), '2026-07-01');
});
test('closing the day while Visits are not ended shows the exact unended count (only the fixed server sentence is read)', async () => {
  const { createWebApi, TEST_ORIGIN, ApiFailure: AF } = await import('./web-api-client');
  const mk = (error: string) => createWebApi({ origin: TEST_ORIGIN, fetcher: (async () => new Response(JSON.stringify({ error }), { status: 409, headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch });
  const csrf = 'A'.repeat(43), id = 'CD-2026-11-25-abcd';
  await assert.rejects(mk('Visits not ended: 3').closeClinicDay!(id, csrf), (e: any) => e instanceof AF && e.status === 409 && e.unendedVisits === 3);
  await assert.rejects(mk('Visits not ended: 3 <script>').closeClinicDay!(id, csrf), (e: any) => e instanceof AF && e.unendedVisits === undefined);
  await assert.rejects(mk('Operation identity conflict').closeClinicDay!(id, csrf), (e: any) => e instanceof AF && e.unendedVisits === undefined);
});
test('a blocked close shows how many Visits are not ended, in English and Arabic, and the day stays OPEN', async () => {
  const calls: string[] = []; const model = new ConnectedPatientSession(api(doctor, calls, { clinicDay: async () => day('OPEN'), closeClinicDay: async () => { throw new ApiFailure(409, 'conflict', undefined, 2); } }));
  const boundary = createProtectedClinicBoundary(model);
  await model.refresh(); boundary.getCurrentClinicDay(); await settle();
  await assert.rejects(Promise.resolve().then(() => boundary.closeClinicDay('Doctor')), /2 visit\(s\) are not ended.*2 زيارة لم تنتهِ/s);
  assert.equal(boundary.getCurrentClinicDay()?.status, 'OPEN');
});
