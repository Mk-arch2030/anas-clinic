'use strict';
// Records one arrival (grade + the patient's own words) in the OPEN Clinic Day. Operational intake only:
// nothing here starts a Visit, and no clinical field is accepted. Doctor, or a Nurse whose Doctor-defined
// delegation names BOTH ARRIVAL and PATIENT_DATA_RECORDING. Neither capability implies the other.
const { randomUUID, createHash } = require('node:crypto');
const { AuthError } = require('../auth/errors');
const { requireUuid } = require('../persistence/clinical-foundation');
const { ArrivalRepository } = require('../persistence/arrival-repository');
const GRADES = ['Normal', 'Moderately Unwell', 'Severely Unwell'];
const KEYS = ['operationId', 'patientId', 'arrivalCondition', 'patientWords'];
function parse(body) {
  if (!body || Object.getPrototypeOf(body) !== Object.prototype || Object.keys(body).length !== KEYS.length || KEYS.some(k => !Object.hasOwn(body, k))) throw new AuthError(400);
  try { requireUuid(body.operationId); requireUuid(body.patientId); } catch { throw new AuthError(400); }
  if (!GRADES.includes(body.arrivalCondition)) throw new AuthError(400);
  const w = body.patientWords;
  if (typeof w !== 'string' || !w.trim() || w.length > 4000 || w.includes('\u0000')) throw new AuthError(400);
  return body;
}
const fingerprint = b => createHash('sha256').update(JSON.stringify(['VIP_ARRIVAL_V1', b.patientId, b.arrivalCondition, b.patientWords])).digest('hex');
const view = r => ({ arrivalId: r.arrival_id, patientId: r.patient_id, clinicDayId: r.clinic_day_id,
  arrivalCondition: r.arrival_condition, patientWords: r.patient_words, recordedAt: new Date(r.recorded_at).toISOString() });
function registerArrivalRoutes(scope, { auth, cookieToken }) {
  registerPendingRoute(scope, { auth, cookieToken });
  scope.post('/arrivals', { bodyLimit: 8192 }, async request => {
    const body = parse(request.body);
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'ARRIVAL', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const repo = new ArrivalRepository(client), actorId = actor.actorIdentityReference, fp = fingerprint(body);
      if (actor.role === 'Nurse') {
        const d = await repo.nurseCapabilities(actorId);
        if (!d || !Array.isArray(d.capabilities) || !d.capabilities.includes('PATIENT_DATA_RECORDING')) throw new AuthError(403);
      }
      const prior = await repo.existing(actorId, body.operationId);
      if (prior) {
        if (prior.meaning_fingerprint !== fp) throw new AuthError(409);
        return { status: 'COMMITTED', result: view(prior) };
      }
      const days = await repo.openDay();
      if (days.length !== 1) throw new AuthError(409);
      if (!await repo.patient(body.patientId)) throw new AuthError(404);
      const row = await repo.record(randomUUID(), body.patientId, days[0].clinic_day_id, actorId, body.arrivalCondition, body.patientWords, body.operationId, fp);
      return { status: 'COMMITTED', result: view({ ...row, arrival_condition: body.arrivalCondition, patient_words: body.patientWords }) };
    });
  });
}
// Doctor-only read. No Nurse disclosure of pending intake is granted by ARRIVAL or VISIT_START.
function registerPendingRoute(scope, { auth, cookieToken }) {
  scope.get('/arrivals/pending', async request => auth.withAuthorized(cookieToken(request.headers.cookie), 'ARRIVAL_PENDING_READ', undefined,
    async ({ client }) => ({ arrivals: (await new ArrivalRepository(client).pending()).map(r => ({ arrivalId: r.arrival_id, patientId: r.patient_id,
      patientName: r.patient_name, patientNumber: r.clinic_patient_number, arrivalCondition: r.arrival_condition, patientWords: r.patient_words,
      recordedAt: new Date(r.recorded_at).toISOString() })) })));
}
module.exports = { registerArrivalRoutes, registerPendingRoute };
