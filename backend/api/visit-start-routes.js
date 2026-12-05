'use strict';
// Starts one Visit from an existing arrival and an OPEN Case, in the OPEN Clinic Day. The Visit takes the
// arrival's grade and the patient's words as recorded; nothing clinical is accepted here. Allowed for the
// Doctor, or a Nurse whose Doctor-defined delegation names VISIT_START (standing until the Doctor revokes it,
// re-read on every request). The acting Doctor or Nurse is recorded as executor (type_confirmed_by = actor).
// This is attribution only, not a separate medical approval, and there is no Doctor confirmation step.
const { randomUUID, createHash } = require('node:crypto');
const { AuthError } = require('../auth/errors');
const { requireUuid } = require('../persistence/clinical-foundation');
const { ClinicalReadRepository } = require('../persistence/clinical-read-repository');
const { VisitStartRepository } = require('../persistence/visit-start-repository');
const KEYS = ['operationId', 'caseId', 'arrivalId'];
function parse(body) {
  if (!body || Object.getPrototypeOf(body) !== Object.prototype || Object.keys(body).length !== KEYS.length || KEYS.some(k => !Object.hasOwn(body, k))) throw new AuthError(400);
  try { KEYS.forEach(k => requireUuid(body[k])); } catch { throw new AuthError(400); }
  return body;
}
const fingerprint = b => createHash('sha256').update(JSON.stringify(['VIP_VISIT_START_V1', b.caseId, b.arrivalId])).digest('hex');
const view = (visitId, b, dayId, actorId, arrival, startedAt) => ({ visitId, caseId: b.caseId, arrivalId: b.arrivalId, clinicDayId: dayId,
  arrivalCondition: arrival.arrival_condition, currentComplaint: arrival.patient_words, encounterStatus: 'AWAITING_DOCTOR',
  protectionState: 'OPEN', startedBy: actorId, startedAt });
// Doctor-only read of a patient's OPEN cases for choosing where a Visit starts. No Nurse case read is granted.
function registerCaseListRoute(scope, { auth, cookieToken }) {
  scope.get('/clinical/patients/:patientId/open-cases', async request => {
    const { patientId } = request.params;
    try { requireUuid(patientId); } catch { throw new AuthError(400); }
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'CASE_LIST_READ', undefined, async ({ client }) => {
      const open = (await new ClinicalReadRepository(client).casesForPatient(patientId)).filter(c => c.lifecycle === 'OPEN');
      // Read-only view of the current Visit started today (the non-cancelled one; if only cancelled Visits exist, the latest cancelled one) (Clinic Day OPEN) for each case. Not a consultation and no clinical write.
      // blocksReplacement tells the screen whether that Visit still holds the day slot: FALSE means it exited without an authorized prescription, so a replacement can start.
      const today = open.length ? (await client.query(`SELECT v.visit_id, v.case_id, v.encounter_status, v.blocks_replacement, v.type_confirmed_by, v.arrival_condition, v.current_complaint, v.recorded_at
        FROM vip_clinical.visits v JOIN public.clinic_days d ON d.clinic_day_id=v.clinic_day_id AND d.status='OPEN' WHERE v.case_id = ANY($1::uuid[]) ORDER BY (v.encounter_status = 'CANCELLED') DESC, v.recorded_at, v.visit_id`, [open.map(c => c.case_id)])).rows : [];
      return { cases: open.map(c => { const v = today.filter(x => x.case_id === c.case_id).pop();
        return { caseId: c.case_id, problemSummary: c.problem_summary, createdAt: c.created_at,
          visitToday: v ? { visitId: v.visit_id, encounterStatus: v.encounter_status, blocksReplacement: v.blocks_replacement, startedBy: v.type_confirmed_by, arrivalCondition: v.arrival_condition, patientWords: v.current_complaint, startedAt: new Date(v.recorded_at).toISOString() } : null }; }) };
    });
  });
}
function registerVisitStartRoutes(scope, { auth, cookieToken }) {
  registerCaseListRoute(scope, { auth, cookieToken });
  scope.post('/visits/start', { bodyLimit: 2048 }, async request => {
    const body = parse(request.body);
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'VISIT_START', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const repo = new VisitStartRepository(client), actorId = actor.actorIdentityReference, fp = fingerprint(body);
      if (actor.role === 'Nurse') {
        const d = await repo.nurseCapabilities(actorId);
        if (!d || !Array.isArray(d.capabilities) || !d.capabilities.includes('VISIT_START')) throw new AuthError(403);
      }
      const prior = await repo.receipt(actorId, body.operationId);
      if (prior) {
        if (prior.operation_kind !== 'VISIT_START' || prior.meaning_fingerprint !== fp) throw new AuthError(409);
        if (prior.actor_id !== actorId || !prior.visit_id || prior.case_id !== body.caseId || prior.committed_result?.visitId !== prior.visit_id) throw new AuthError(503);
        return { status: 'COMMITTED', result: structuredClone(prior.committed_result) };
      }
      const days = await repo.openDay();
      if (days.length !== 1) throw new AuthError(409);
      const arrival = await repo.arrival(body.arrivalId);
      if (!arrival) throw new AuthError(404);
      if (arrival.clinic_day_id !== days[0].clinic_day_id) throw new AuthError(409);
      const kase = await repo.openCase(body.caseId);
      if (!kase) throw new AuthError(404);
      if (kase.lifecycle !== 'OPEN' || kase.patient_id !== arrival.patient_id) throw new AuthError(409);
      if (await repo.arrivalUsed(body.arrivalId)) throw new AuthError(409);
      // Owner rule: same Case + same Clinic Day continues the existing Visit. No new Visit; the partial unique index (014, non-cancelled Visits only) enforces it under concurrency. A cancelled Visit does not block a replacement (owner, 7:17 PM).
      if (await repo.caseDayVisit(body.caseId, days[0].clinic_day_id)) throw new AuthError(409);
      const row = await repo.start(randomUUID(), body.caseId, days[0].clinic_day_id, actorId, arrival, body.operationId);
      const result = view(row.visit_id, body, days[0].clinic_day_id, actorId, arrival, new Date(row.recorded_at).toISOString());
      await repo.saveReceipt(actorId, body.operationId, fp, body.caseId, row.visit_id, kase.lifecycle_version, result);
      return { status: 'COMMITTED', result };
    });
  });
}
module.exports = { registerVisitStartRoutes };
