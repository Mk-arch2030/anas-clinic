'use strict';
// Patient personal-data correction (agreed with the owner on WhatsApp, Nov 25 9:02 to 9:05 PM): five fields only, a written reason, append-only old/new/actor/time history,
// Doctor only for now. The Nurse path (explicit delegation agreed, rule for a patient WITH_DOCTOR still open) is NOT built. The history read route is Doctor only (owner, Nov 25 9:32 PM: only the Doctor may view it).
// Validation mirrors registration (secured-patient-composition registrationBody). CPN, patient id and registration date are not editable: any other key is a 400.
const { createHash } = require('node:crypto');
const { AuthError } = require('../auth/errors');
const { requireUuid } = require('../persistence/clinical-foundation');
const { calculateAge } = require('../../domain/patient');
const FIELDS = { name: 'name', profession: 'profession', phone: 'phone', gender: 'gender', dateOfBirth: 'date_of_birth' };
const KEYS = ['changes', 'expected', 'operationId', 'patientId', 'reason'];
const isStr = v => typeof v === 'string' && v.length <= 256;
function validValue(k, v) {
  if (!isStr(v)) return false;
  if (k === 'profession') return true; // registration allows an empty profession; name, phone and date of birth may not be emptied
  if (!v.trim()) return false;
  if (k === 'gender') return v === 'Male' || v === 'Female';
  if (k === 'dateOfBirth') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v || v > new Date().toISOString().slice(0, 10)) return false;
    try { calculateAge(v); } catch { return false; }
  }
  return true;
}
function parse(body) {
  if (!body || Object.getPrototypeOf(body) !== Object.prototype || Object.keys(body).length !== KEYS.length || KEYS.some(k => !Object.hasOwn(body, k))) throw new AuthError(400);
  try { requireUuid(body.operationId); requireUuid(body.patientId); } catch { throw new AuthError(400); }
  if (typeof body.reason !== 'string' || !body.reason.trim() || body.reason.length > 1000) throw new AuthError(400);
  const { changes, expected } = body;
  for (const o of [changes, expected]) if (!o || Object.getPrototypeOf(o) !== Object.prototype) throw new AuthError(400);
  const ks = Object.keys(changes);
  if (!ks.length || ks.some(k => !Object.hasOwn(FIELDS, k)) || Object.keys(expected).length !== ks.length || ks.some(k => !Object.hasOwn(expected, k) || !isStr(expected[k]))) throw new AuthError(400);
  if (ks.some(k => !validValue(k, changes[k]))) throw new AuthError(400);
  return { ...body, ks: ks.sort() };
}
const fingerprint = b => createHash('sha256').update(JSON.stringify(['VIP_PATIENT_PERSONAL_EDIT_V1', b.patientId, b.reason.trim(), b.ks.map(k => [k, b.expected[k], b.changes[k]])])).digest('hex');
// Clinic Day and consultation gate (owner, WhatsApp Nov 25 9:33 to 9:34 PM, combined boundary relayed by main): a delegated Nurse may correct personal data only inside the OPEN Clinic Day and never while
// the patient has a Visit WITH_DOCTOR (the consultation is in progress; Exit ends it). Before the consultation starts (AWAITING_DOCTOR) and after Exit or cancel it is allowed. The Doctor is not gated; the Doctor's
// edit records the open Clinic Day when one exists. The row locks make a concurrent encounter start or day close wait for this transaction, so the check cannot go stale before commit.
async function nurseGate(client, actor, patientId) {
  const days = (await client.query(`SELECT clinic_day_id FROM public.clinic_days WHERE status='OPEN' FOR SHARE`)).rows;
  if (actor.role !== 'Nurse') return days.length === 1 ? days[0].clinic_day_id : null;
  if (days.length !== 1) throw new AuthError(409);
  const live = (await client.query(`SELECT v.visit_id FROM vip_clinical.visits v JOIN vip_clinical.cases c ON c.case_id=v.case_id WHERE c.patient_id=$1 AND v.encounter_status='WITH_DOCTOR' FOR SHARE OF v`, [patientId])).rows;
  if (live.length) throw new AuthError(409);
  return days[0].clinic_day_id;
}
// Advisory edit state for the Nurse screen (no locks; nurseGate re-checks under lock at write time): why editing is not available right now, or OPEN.
async function editState(client, patientId) {
  const days = (await client.query(`SELECT 1 FROM public.clinic_days WHERE status='OPEN'`)).rows;
  if (days.length !== 1) return 'NO_OPEN_DAY';
  const live = (await client.query(`SELECT 1 FROM vip_clinical.visits v JOIN vip_clinical.cases c ON c.case_id=v.case_id WHERE c.patient_id=$1 AND v.encounter_status='WITH_DOCTOR' LIMIT 1`, [patientId])).rows;
  return live.length ? 'CONSULTATION_IN_PROGRESS' : 'OPEN';
}
function registerPatientEditRoutes(scope, { auth, cookieToken }) {
  scope.post('/patients/personal-edit', { bodyLimit: 8192 }, async request => {
    const body = parse(request.body);
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'PATIENT_PERSONAL_EDIT', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const actorId = actor.actorIdentityReference, fp = fingerprint(body);
      const prior = (await client.query('SELECT field_name, meaning_fingerprint FROM vip_clinical.patient_personal_edits WHERE edited_by=$1 AND operation_id=$2', [actorId, body.operationId])).rows;
      const current = async () => (await client.query(`SELECT patient_id, clinic_patient_number, name, date_of_birth::text AS date_of_birth, profession, phone, gender FROM public.patients WHERE patient_id=$1`, [body.patientId])).rows[0];
      const shape = r => ({ patientId: r.patient_id, clinicPatientNumber: r.clinic_patient_number, name: r.name, dateOfBirth: r.date_of_birth, profession: r.profession, phone: r.phone, gender: r.gender });
      if (prior.length) {
        if (prior.some(p => p.meaning_fingerprint !== fp) || prior.length !== body.ks.length) throw new AuthError(409);
        const r = await current(); if (!r) throw new AuthError(503);
        return { status: 'COMMITTED', result: { patient: shape(r), changedFields: body.ks } };
      }
      const row = (await client.query(`SELECT patient_id, clinic_patient_number, name, date_of_birth::text AS date_of_birth, profession, phone, gender FROM public.patients WHERE patient_id=$1 FOR UPDATE`, [body.patientId])).rows[0];
      if (!row) throw new AuthError(404);
      const dayId = await nurseGate(client, actor, body.patientId);
      // Stale-edit guard: the editor must have seen the current value of every field being changed. A no-op field is refused.
      for (const k of body.ks) { if (row[FIELDS[k]] !== body.expected[k]) throw new AuthError(409); if (row[FIELDS[k]] === body.changes[k]) throw new AuthError(400); }
      const at = new Date((await client.query('SELECT clock_timestamp() AS t')).rows[0].t).toISOString();
      const sets = body.ks.map((k, i) => `${FIELDS[k]}=$${i + 2}`).join(', ');
      const upd = await client.query(`UPDATE public.patients SET ${sets} WHERE patient_id=$1 RETURNING patient_id`, [body.patientId, ...body.ks.map(k => body.changes[k])]);
      if (upd.rows.length !== 1) throw new AuthError(503);
      for (const k of body.ks) {
        await client.query(`INSERT INTO vip_clinical.patient_personal_edits (operation_id,patient_id,field_name,old_value,new_value,reason,edited_by,edited_at,meaning_fingerprint,clinic_day_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [body.operationId, body.patientId, FIELDS[k], row[FIELDS[k]], body.changes[k], body.reason.trim(), actorId, at, fp, dayId]);
      }
      const after = await current();
      return { status: 'COMMITTED', result: { patient: shape(after), changedFields: body.ks, editedAt: at } };
    });
  });
  // The five personal fields of one patient, for whoever holds the edit authority (Doctor, or a Nurse with the explicit PATIENT_PERSONAL_EDIT grant): exactly what the editor needs to see, nothing clinical,
  // no history. A Nurse without the grant gets 403. Read-only (array form: no CSRF on a GET).
  scope.get('/patients/:patientId/personal-fields', async request => {
    const { patientId } = request.params;
    try { requireUuid(patientId); } catch { throw new AuthError(400); }
    return auth.withAuthorized(cookieToken(request.headers.cookie), ['PATIENT_PERSONAL_EDIT'], undefined, async ({ client }) => {
      const r = (await client.query(`SELECT patient_id, clinic_patient_number, name, date_of_birth::text AS date_of_birth, profession, phone, gender FROM public.patients WHERE patient_id=$1`, [patientId])).rows[0];
      if (!r) throw new AuthError(404);
      return { patient: { patientId: r.patient_id, clinicPatientNumber: r.clinic_patient_number, name: r.name, dateOfBirth: r.date_of_birth, profession: r.profession, phone: r.phone, gender: r.gender }, editState: await editState(client, patientId) };
    });
  });
  // Doctor-only history of personal-data corrections of one patient, newest first. A Nurse is refused (403) even with every delegation grant: the operation is in the Doctor-only list.
  // editedByRole comes from the actors table (the only grounded identity); no display name is invented. editedBy stays as the audit reference.
  scope.get('/patients/:patientId/personal-edits', async request => {
    const { patientId } = request.params;
    try { requireUuid(patientId); } catch { throw new AuthError(400); }
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'PATIENT_PERSONAL_EDIT_HISTORY_READ', undefined, async ({ client }) => {
      if (!(await client.query('SELECT 1 FROM public.patients WHERE patient_id=$1', [patientId])).rows.length) throw new AuthError(404);
      const rows = (await client.query(`SELECT x.operation_id, x.field_name, x.old_value, x.new_value, x.reason, x.edited_by, a.actor_role, x.edited_at, d.working_date::text AS working_date
        FROM vip_clinical.patient_personal_edits x LEFT JOIN public.actors a ON a.actor_id=x.edited_by LEFT JOIN public.clinic_days d ON d.clinic_day_id=x.clinic_day_id WHERE x.patient_id=$1 ORDER BY x.edited_at DESC, x.operation_id, x.field_name`, [patientId])).rows;
      const API = Object.fromEntries(Object.entries(FIELDS).map(([k, v]) => [v, k])), groups = new Map();
      for (const r of rows) {
        const key = r.edited_by + '|' + r.operation_id;
        if (!groups.has(key)) groups.set(key, { operationId: r.operation_id, editedAt: new Date(r.edited_at).toISOString(), editedBy: r.edited_by, editedByRole: r.actor_role === 'DOCTOR' ? 'Doctor' : r.actor_role === 'NURSE' ? 'Nurse' : 'Unknown', workingDate: r.working_date, reason: r.reason, changes: [] });
        groups.get(key).changes.push({ field: API[r.field_name], oldValue: r.old_value, newValue: r.new_value });
      }
      return { edits: [...groups.values()] };
    });
  });
}
module.exports = { registerPatientEditRoutes };
