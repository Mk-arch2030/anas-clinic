'use strict';
// Visit Exit: ends the encounter only (WITH_DOCTOR -> EXITED). Doctor, or a Nurse with an explicit EXIT grant (checked by the authorization layer at access time).
// The saved consultation must exist first (owner rule). Exit does not touch the consultation or the edit period. Owner rule (Hamo, WhatsApp 6:22 PM): Exit must happen before the Doctor closes the Clinic Day, so only the OPEN Day. Durable receipt gives idempotent replay; append-only exit record keeps who, when and authority.
const { createHash } = require('node:crypto');
const { AuthError } = require('../auth/errors');
const { requireUuid } = require('../persistence/clinical-foundation');
const KEYS = ['operationId', 'visitId'];
function parse(body) {
  if (!body || Object.getPrototypeOf(body) !== Object.prototype || Object.keys(body).length !== KEYS.length || KEYS.some(k => !Object.hasOwn(body, k))) throw new AuthError(400);
  try { KEYS.forEach(k => requireUuid(body[k])); } catch { throw new AuthError(400); }
  return body;
}
const fingerprint = b => createHash('sha256').update(JSON.stringify(['VIP_VISIT_EXIT_V1', b.visitId])).digest('hex');
function registerExitRoutes(scope, { auth, cookieToken }) {
  // Nurse exit list (owner-approved on WhatsApp, Nov 25 6:58-6:59 PM): needs BOTH the OPERATIONAL_VIEW and EXIT grants, open Clinic Day only, only visits that are ready to exit
  // (WITH_DOCTOR with a saved consultation). Returns visitId, patient name and CPN only: no consultation content, no saved flag, no other status.
  scope.get('/visits/exitable', async request => auth.withAuthorized(cookieToken(request.headers.cookie), ['OPERATIONAL_VIEW', 'EXIT'], undefined, async ({ client }) => {
    const days = (await client.query(`SELECT clinic_day_id FROM public.clinic_days WHERE status='OPEN'`)).rows;
    if (days.length !== 1) throw new AuthError(409);
    const rows = (await client.query(`SELECT v.visit_id, p.name, p.clinic_patient_number
      FROM vip_clinical.visits v JOIN vip_clinical.cases c ON c.case_id=v.case_id JOIN public.patients p ON p.patient_id=c.patient_id
      WHERE v.clinic_day_id=$1 AND v.encounter_status='WITH_DOCTOR' AND EXISTS (SELECT 1 FROM vip_clinical.visit_consultations vc WHERE vc.visit_id=v.visit_id)
      ORDER BY lower(p.name), v.visit_id LIMIT 200`, [days[0].clinic_day_id])).rows;
    return { visits: rows.map(r => ({ visitId: r.visit_id, patientName: r.name, patientNumber: r.clinic_patient_number })) };
  }));
  scope.post('/visits/exit', { bodyLimit: 1024 }, async request => {
    const body = parse(request.body);
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'EXIT', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const actorId = actor.actorIdentityReference, fp = fingerprint(body);
      const prior = (await client.query('SELECT * FROM vip_clinical.operation_receipts WHERE actor_id=$1 AND operation_id=$2', [actorId, body.operationId])).rows[0];
      if (prior) {
        if (prior.operation_kind !== 'VISIT_EXIT' || prior.meaning_fingerprint !== fp) throw new AuthError(409);
        if (prior.visit_id !== body.visitId || prior.committed_result?.visitId !== prior.visit_id) throw new AuthError(503);
        return { status: 'COMMITTED', result: structuredClone(prior.committed_result) };
      }
      const days = (await client.query(`SELECT clinic_day_id FROM public.clinic_days WHERE status='OPEN' FOR SHARE`)).rows;
      if (days.length !== 1) throw new AuthError(409);
      const visit = (await client.query(`SELECT v.visit_id, v.case_id, v.clinic_day_id, v.encounter_status, c.lifecycle_version
        FROM vip_clinical.visits v JOIN vip_clinical.cases c ON c.case_id=v.case_id WHERE v.visit_id=$1 FOR UPDATE OF v`, [body.visitId])).rows[0];
      if (!visit) throw new AuthError(404);
      if (visit.clinic_day_id !== days[0].clinic_day_id) throw new AuthError(409);
      if (visit.encounter_status !== 'WITH_DOCTOR') throw new AuthError(409);
      const saved = (await client.query('SELECT 1 FROM vip_clinical.visit_consultations WHERE visit_id=$1', [body.visitId])).rows.length;
      if (saved !== 1) throw new AuthError(409);
      const at = new Date((await client.query('SELECT clock_timestamp() AS t')).rows[0].t).toISOString();
      // Owner decision (Dec 5): an Exit without an authorized prescription must not dead-end the day, so the
      // Visit releases its day slot when nothing is authorized (migration 023). A Visit that carries an
      // authorized prescription keeps the slot; a replacement is refused. Authorization of a first-version
      // draft is impossible after Exit, so this answer cannot change later.
      const authorized = (await client.query(`SELECT 1 FROM vip_clinical.prescriptions p
        JOIN vip_clinical.prescription_authorizations a ON a.prescription_id=p.prescription_id WHERE p.visit_id=$1 LIMIT 1`, [body.visitId])).rows.length === 1;
      const moved = await client.query(`UPDATE vip_clinical.visits SET encounter_status='EXITED', blocks_replacement=$2 WHERE visit_id=$1 AND encounter_status='WITH_DOCTOR' RETURNING visit_id`, [body.visitId, authorized]);
      if (moved.rows.length !== 1) throw new AuthError(409);
      const authority = actor.role === 'Doctor' ? 'DOCTOR' : 'NURSE_EXIT_GRANT';
      await client.query('INSERT INTO vip_clinical.visit_exits (visit_id,exited_by,exited_at,authority,meaning_fingerprint) VALUES ($1,$2,$3,$4,$5)', [body.visitId, actorId, at, authority, fp]);
      const result = { visitId: visit.visit_id, caseId: visit.case_id, clinicDayId: visit.clinic_day_id, encounterStatus: 'EXITED', exitedBy: actorId, exitedAt: at, authority };
      await client.query(`INSERT INTO vip_clinical.operation_receipts (actor_id,operation_id,operation_kind,schema_version,meaning_fingerprint,case_id,visit_id,resulting_version,committed_result,recorded_at)
        VALUES ($1,$2,'VISIT_EXIT',1,$3,$4,$5,$6,$7::jsonb,$8)`, [actorId, body.operationId, fp, visit.case_id, visit.visit_id, visit.lifecycle_version, JSON.stringify(result), at]);
      return { status: 'COMMITTED', result };
    });
  });
}
module.exports = { registerExitRoutes };
