'use strict';
// Doctor-only explicit encounter start: moves one Visit from AWAITING_DOCTOR to WITH_DOCTOR, as the repo contract names it.
// Operational status only. It accepts no clinical content, records no diagnosis, treatment or Rx, and no Nurse scope exists for it.
// Allowed only while the Visit's own Clinic Day is the OPEN day. Durable receipt gives idempotent replay.
const { createHash } = require('node:crypto');
const { AuthError } = require('../auth/errors');
const { requireUuid } = require('../persistence/clinical-foundation');
const KEYS = ['operationId', 'visitId'];
function parse(body) {
  if (!body || Object.getPrototypeOf(body) !== Object.prototype || Object.keys(body).length !== KEYS.length || KEYS.some(k => !Object.hasOwn(body, k))) throw new AuthError(400);
  try { KEYS.forEach(k => requireUuid(body[k])); } catch { throw new AuthError(400); }
  return body;
}
const fingerprint = b => createHash('sha256').update(JSON.stringify(['VIP_ENCOUNTER_START_V1', b.visitId])).digest('hex');
function registerEncounterStartRoutes(scope, { auth, cookieToken }) {
  scope.post('/visits/encounter-start', { bodyLimit: 1024 }, async request => {
    const body = parse(request.body);
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'ENCOUNTER_START', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const actorId = actor.actorIdentityReference, fp = fingerprint(body);
      const prior = (await client.query('SELECT * FROM vip_clinical.operation_receipts WHERE actor_id=$1 AND operation_id=$2', [actorId, body.operationId])).rows[0];
      if (prior) {
        if (prior.operation_kind !== 'ENCOUNTER_START' || prior.meaning_fingerprint !== fp) throw new AuthError(409);
        if (prior.visit_id !== body.visitId || prior.committed_result?.visitId !== prior.visit_id) throw new AuthError(503);
        return { status: 'COMMITTED', result: structuredClone(prior.committed_result) };
      }
      const days = (await client.query(`SELECT clinic_day_id FROM public.clinic_days WHERE status='OPEN' FOR SHARE`)).rows;
      if (days.length !== 1) throw new AuthError(409);
      const visit = (await client.query(`SELECT v.visit_id, v.case_id, v.clinic_day_id, v.encounter_status, c.lifecycle_version
        FROM vip_clinical.visits v JOIN vip_clinical.cases c ON c.case_id=v.case_id WHERE v.visit_id=$1 FOR UPDATE OF v`, [body.visitId])).rows[0];
      if (!visit) throw new AuthError(404);
      if (visit.clinic_day_id !== days[0].clinic_day_id) throw new AuthError(409);
      if (visit.encounter_status !== 'AWAITING_DOCTOR') throw new AuthError(409);
      const at = (await client.query('SELECT clock_timestamp() AS t')).rows[0].t;
      const moved = await client.query(`UPDATE vip_clinical.visits SET encounter_status='WITH_DOCTOR' WHERE visit_id=$1 AND encounter_status='AWAITING_DOCTOR' RETURNING visit_id`, [body.visitId]);
      if (moved.rows.length !== 1) throw new AuthError(409);
      const result = { visitId: visit.visit_id, caseId: visit.case_id, clinicDayId: visit.clinic_day_id, encounterStatus: 'WITH_DOCTOR', startedBy: actorId, startedAt: new Date(at).toISOString() };
      await client.query(`INSERT INTO vip_clinical.operation_receipts (actor_id,operation_id,operation_kind,schema_version,meaning_fingerprint,case_id,visit_id,resulting_version,committed_result,recorded_at)
        VALUES ($1,$2,'ENCOUNTER_START',1,$3,$4,$5,$6,$7::jsonb,$8)`, [actorId, body.operationId, fp, visit.case_id, visit.visit_id, visit.lifecycle_version, JSON.stringify(result), result.startedAt]);
      return { status: 'COMMITTED', result };
    });
  });
}
module.exports = { registerEncounterStartRoutes };
