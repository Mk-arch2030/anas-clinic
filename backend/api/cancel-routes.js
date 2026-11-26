'use strict';
// Visit cancellation (owner-approved on WhatsApp, Nov 25 6:44-6:46 PM): Doctor only, written reason required, the Visit and its cancellation record are kept (no deletion),
// and only a Visit with no saved consultation may be cancelled. Open Clinic Day only (every Visit ends before the Day closes). Replacement after cancel: see migration 014 (owner, 7:17 PM); a cancelled Visit is never reopened.
const { createHash } = require('node:crypto');
const { AuthError } = require('../auth/errors');
const { requireUuid } = require('../persistence/clinical-foundation');
const KEYS = ['operationId', 'reason', 'visitId'];
function parse(body) {
  if (!body || Object.getPrototypeOf(body) !== Object.prototype || Object.keys(body).length !== KEYS.length || KEYS.some(k => !Object.hasOwn(body, k))) throw new AuthError(400);
  try { requireUuid(body.operationId); requireUuid(body.visitId); } catch { throw new AuthError(400); }
  if (typeof body.reason !== 'string' || !body.reason.trim() || body.reason.length > 1000) throw new AuthError(400);
  return body;
}
const fingerprint = b => createHash('sha256').update(JSON.stringify(['VIP_VISIT_CANCEL_V1', b.visitId, b.reason])).digest('hex');
function registerCancelRoutes(scope, { auth, cookieToken }) {
  scope.post('/visits/cancel', { bodyLimit: 4096 }, async request => {
    const body = parse(request.body);
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'VISIT_CANCEL', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const actorId = actor.actorIdentityReference, fp = fingerprint(body);
      const prior = (await client.query('SELECT * FROM vip_clinical.operation_receipts WHERE actor_id=$1 AND operation_id=$2', [actorId, body.operationId])).rows[0];
      if (prior) {
        if (prior.operation_kind !== 'VISIT_CANCEL' || prior.meaning_fingerprint !== fp) throw new AuthError(409);
        if (prior.visit_id !== body.visitId || prior.committed_result?.visitId !== prior.visit_id) throw new AuthError(503);
        return { status: 'COMMITTED', result: structuredClone(prior.committed_result) };
      }
      const days = (await client.query(`SELECT clinic_day_id FROM public.clinic_days WHERE status='OPEN' FOR SHARE`)).rows;
      if (days.length !== 1) throw new AuthError(409);
      const visit = (await client.query(`SELECT v.visit_id, v.case_id, v.clinic_day_id, v.encounter_status, c.lifecycle_version
        FROM vip_clinical.visits v JOIN vip_clinical.cases c ON c.case_id=v.case_id WHERE v.visit_id=$1 FOR UPDATE OF v`, [body.visitId])).rows[0];
      if (!visit) throw new AuthError(404);
      if (visit.clinic_day_id !== days[0].clinic_day_id || !['AWAITING_DOCTOR', 'WITH_DOCTOR'].includes(visit.encounter_status)) throw new AuthError(409);
      if ((await client.query('SELECT 1 FROM vip_clinical.visit_consultations WHERE visit_id=$1', [body.visitId])).rows.length) throw new AuthError(409);
      const at = new Date((await client.query('SELECT clock_timestamp() AS t')).rows[0].t).toISOString();
      const moved = await client.query(`UPDATE vip_clinical.visits SET encounter_status='CANCELLED' WHERE visit_id=$1 AND encounter_status=$2 RETURNING visit_id`, [body.visitId, visit.encounter_status]);
      if (moved.rows.length !== 1) throw new AuthError(409);
      await client.query('INSERT INTO vip_clinical.visit_cancellations (visit_id,cancelled_by,cancelled_at,reason,status_before,meaning_fingerprint) VALUES ($1,$2,$3,$4,$5,$6)',
        [body.visitId, actorId, at, body.reason.trim(), visit.encounter_status, fp]);
      const result = { visitId: visit.visit_id, caseId: visit.case_id, clinicDayId: visit.clinic_day_id, encounterStatus: 'CANCELLED', cancelledBy: actorId, cancelledAt: at, reason: body.reason.trim() };
      await client.query(`INSERT INTO vip_clinical.operation_receipts (actor_id,operation_id,operation_kind,schema_version,meaning_fingerprint,case_id,visit_id,resulting_version,committed_result,recorded_at)
        VALUES ($1,$2,'VISIT_CANCEL',1,$3,$4,$5,$6,$7::jsonb,$8)`, [actorId, body.operationId, fp, visit.case_id, visit.visit_id, visit.lifecycle_version, JSON.stringify(result), at]);
      return { status: 'COMMITTED', result };
    });
  });
  // Doctor-only read of the kept cancellation record (owner, Nov 25 7:34 PM: reason, actor and time visible to the Doctor only, not the Nurse).
  // Uses the Doctor-only CASE_LIST_READ read operation: a Nurse is refused (403) whatever grants she holds. Returns exactly 5 keys.
  scope.get('/visits/:visitId/cancellation', async request => {
    const { visitId } = request.params;
    try { requireUuid(visitId); } catch { throw new AuthError(400); }
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'CASE_LIST_READ', undefined, async ({ client }) => {
      const r = (await client.query('SELECT visit_id, cancelled_by, cancelled_at, reason, status_before FROM vip_clinical.visit_cancellations WHERE visit_id=$1', [visitId])).rows[0];
      if (!r) throw new AuthError(404);
      return { visitId: r.visit_id, cancelledBy: r.cancelled_by, cancelledAt: new Date(r.cancelled_at).toISOString(), reason: r.reason, statusBefore: r.status_before };
    });
  });
  // Doctor-only list of every cancelled Visit of a patient (all Cases, all days, repeated cancels, closed days included). Same Doctor-only read operation: a Nurse is refused (403).
  // cancelledByRole comes from the actors table (the only grounded identity there); no display name is invented. cancelledBy stays as the audit reference.
  scope.get('/clinical/patients/:patientId/cancelled-visits', async request => {
    const { patientId } = request.params;
    try { requireUuid(patientId); } catch { throw new AuthError(400); }
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'CASE_LIST_READ', undefined, async ({ client }) => {
      const rows = (await client.query(`SELECT x.visit_id, v.case_id, c.problem_summary, d.working_date::text AS working_date, x.cancelled_by, a.actor_role, x.cancelled_at, x.reason, x.status_before
        FROM vip_clinical.visit_cancellations x JOIN vip_clinical.visits v ON v.visit_id=x.visit_id JOIN vip_clinical.cases c ON c.case_id=v.case_id
        JOIN public.clinic_days d ON d.clinic_day_id=v.clinic_day_id LEFT JOIN public.actors a ON a.actor_id=x.cancelled_by
        WHERE c.patient_id=$1 ORDER BY x.cancelled_at DESC, x.visit_id`, [patientId])).rows;
      return { cancelledVisits: rows.map(r => ({ visitId: r.visit_id, caseId: r.case_id, caseSummary: r.problem_summary, workingDate: r.working_date, cancelledBy: r.cancelled_by, cancelledByRole: r.actor_role === 'DOCTOR' ? 'Doctor' : r.actor_role === 'NURSE' ? 'Nurse' : 'Unknown', cancelledAt: new Date(r.cancelled_at).toISOString(), reason: r.reason, statusBefore: r.status_before })) };
    });
  });
}
module.exports = { registerCancelRoutes };
