'use strict';
// Doctor-only consultation save for one Visit already WITH_DOCTOR on the OPEN Clinic Day. (Scope note only; authority is not recorded in code.)
// Fields are the existing consultation screen's, minus medications, counseling and Rx. Insert-only: one record per Visit.
// A second FIRST-save with different content is refused (409); changes go through /visits/consultation/revise (append-only revisions). Exit/protection are not decided and not here.
const { createHash, randomUUID } = require('node:crypto');
const { AuthError } = require('../auth/errors');
const { requireUuid } = require('../persistence/clinical-foundation');
const isObj = v => v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const keysIn = (o, allowed) => Object.keys(o).every(k => allowed.includes(k));
const text = v => { if (typeof v !== 'string' || v.includes('\0') || v.length > 4000) throw new AuthError(400); const t = v.trim(); return t || undefined; };
const num = (v, lo, hi, int) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi || (int && !Number.isInteger(v))) throw new AuthError(400); return v; };
const VITALS = { bpSystolic: [0, 400, true], bpDiastolic: [0, 400, true], heartRate: [0, 400, true], respiratoryRate: [0, 200, true], temperatureC: [20, 50, false], spo2: [0, 100, false] };
function normalize(c) {
  if (!isObj(c) || !keysIn(c, ['complaint', 'vitals', 'examNotes', 'preliminaryDiagnosis', 'finalDiagnosis', 'investigations', 'treatmentAdvice', 'patientInstructions', 'followUp'])) throw new AuthError(400);
  const out = {};
  for (const k of ['complaint', 'examNotes', 'preliminaryDiagnosis', 'finalDiagnosis', 'treatmentAdvice', 'patientInstructions']) if (c[k] !== undefined) { const t = text(c[k]); if (t) out[k] = t; }
  if (c.vitals !== undefined) { if (!isObj(c.vitals) || !keysIn(c.vitals, Object.keys(VITALS))) throw new AuthError(400);
    const v = {}; for (const k of Object.keys(VITALS)) if (c.vitals[k] !== undefined) v[k] = num(c.vitals[k], ...VITALS[k]); if (Object.keys(v).length) out.vitals = v; }
  if (c.investigations !== undefined) { if (!Array.isArray(c.investigations) || c.investigations.length > 50) throw new AuthError(400);
    const list = c.investigations.map(i => { if (!isObj(i) || !keysIn(i, ['category', 'name', 'notes']) || i.name === undefined) throw new AuthError(400);
      const name = text(i.name); if (!name) throw new AuthError(400); const r = { name }; if (i.category !== undefined) { const t = text(i.category); if (t) r.category = t; } if (i.notes !== undefined) { const t = text(i.notes); if (t) r.notes = t; } return r; });
    if (list.length) out.investigations = list; }
  if (c.followUp !== undefined) { const f = c.followUp; if (!isObj(f) || !keysIn(f, ['required', 'days', 'instructions']) || typeof f.required !== 'boolean') throw new AuthError(400);
    const r = { required: f.required };
    if (f.required) { if (f.days !== undefined) r.days = num(f.days, 1, 3650, true); } else if (f.days !== undefined) throw new AuthError(400);
    if (f.instructions !== undefined) { const t = text(f.instructions); if (t) r.instructions = t; } out.followUp = r; }
  if (!Object.keys(out).length) throw new AuthError(400);
  const order = ['complaint', 'vitals', 'examNotes', 'preliminaryDiagnosis', 'finalDiagnosis', 'investigations', 'treatmentAdvice', 'patientInstructions', 'followUp'];
  return Object.fromEntries(order.filter(k => out[k] !== undefined).map(k => [k, out[k]]));
}
function parse(body) {
  if (!isObj(body) || Object.keys(body).length !== 3 || ['operationId', 'visitId', 'consultation'].some(k => !Object.hasOwn(body, k))) throw new AuthError(400);
  try { requireUuid(body.operationId); requireUuid(body.visitId); } catch { throw new AuthError(400); }
  return { operationId: body.operationId, visitId: body.visitId, content: normalize(body.consultation) };
}
const fingerprint = p => createHash('sha256').update(JSON.stringify(['VIP_CONSULTATION_SAVE_V1', p.visitId, p.content])).digest('hex');

// Edit tiers as implemented: investigations and treatment advice are the stronger tier; every other field is the standard tier.
const STRONG = ['investigations', 'treatmentAdvice'];
async function current(client, visitId) {
  const o = (await client.query('SELECT consultation_id, saved_by, saved_at, content FROM vip_clinical.visit_consultations WHERE visit_id=$1', [visitId])).rows[0];
  if (!o) return undefined;
  const r = (await client.query('SELECT revision_no, revised_by, revised_at, content FROM vip_clinical.consultation_revisions WHERE visit_id=$1 ORDER BY revision_no DESC LIMIT 1', [visitId])).rows[0];
  return r ? { consultationId: o.consultation_id, revisionNo: r.revision_no, by: r.revised_by, at: new Date(r.revised_at).toISOString(), content: r.content }
    : { consultationId: o.consultation_id, revisionNo: 0, by: o.saved_by, at: new Date(o.saved_at).toISOString(), content: o.content };
}
const ALL = ['complaint', 'vitals', 'examNotes', 'preliminaryDiagnosis', 'finalDiagnosis', 'investigations', 'treatmentAdvice', 'patientInstructions', 'followUp'];
// jsonb does not keep key order, so compare canonically (sorted keys), never by raw JSON text.
const canon = v => Array.isArray(v) ? v.map(canon) : (v && typeof v === 'object') ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v;
const changedFields = (a, b) => ALL.filter(k => JSON.stringify(canon(a[k] ?? null)) !== JSON.stringify(canon(b[k] ?? null)));
// Neutral acknowledgement typed by the Doctor for an exceptional (post-period) correction. It acknowledges the exception and the reviewed changes only.
const EXCEPTION_PHRASES = ['أراجع التغييرات وأؤكد التصحيح الاستثنائي بعد انتهاء المهلة', 'I reviewed the changes and confirm this exceptional correction after the edit period'];
function parseRevise(body, exception) {
  const req = ['operationId', 'visitId', 'expectedRevision', 'consultation', 'reason', 'confirm', ...(exception ? ['necessity', 'acknowledgement'] : [])];
  if (!isObj(body) || !keysIn(body, [...req, 'strongConfirm', 'reviewedStrongFields']) || req.some(k => !Object.hasOwn(body, k))) throw new AuthError(400);
  try { requireUuid(body.operationId); requireUuid(body.visitId); } catch { throw new AuthError(400); }
  if (!Number.isInteger(body.expectedRevision) || body.expectedRevision < 0 || body.expectedRevision > 100000) throw new AuthError(400);
  if (body.confirm !== true) throw new AuthError(400);
  const reason = text(body.reason); if (!reason) throw new AuthError(400);
  if (body.strongConfirm !== undefined && typeof body.strongConfirm !== 'boolean') throw new AuthError(400);
  const rs = body.reviewedStrongFields === undefined ? [] : body.reviewedStrongFields;
  if (!Array.isArray(rs) || rs.length > 2 || rs.some(k => !STRONG.includes(k)) || new Set(rs).size !== rs.length) throw new AuthError(400);
  let necessity; if (exception) { necessity = text(body.necessity); if (!necessity || typeof body.acknowledgement !== 'string' || !EXCEPTION_PHRASES.includes(body.acknowledgement.trim())) throw new AuthError(400); }
  return { operationId: body.operationId, visitId: body.visitId, expectedRevision: body.expectedRevision, content: normalize(body.consultation), reason, necessity, strongConfirm: body.strongConfirm, reviewedStrongFields: rs };
}
const reviseFingerprint = p => createHash('sha256').update(JSON.stringify([p.necessity === undefined ? 'VIP_CONSULTATION_REVISE_V1' : 'VIP_CONSULTATION_REVISE_EXCEPTION_V1', p.visitId, p.expectedRevision, p.reason, p.necessity ?? null, p.content, [...p.reviewedStrongFields].sort(), p.strongConfirm === true])).digest('hex');
function registerConsultationRoutes(scope, { auth, cookieToken }) {
  scope.post('/visits/consultation', { bodyLimit: 65536 }, async request => {
    const p = parse(request.body);
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'CONSULTATION_SAVE', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const actorId = actor.actorIdentityReference, fp = fingerprint(p);
      const prior = (await client.query('SELECT * FROM vip_clinical.operation_receipts WHERE actor_id=$1 AND operation_id=$2', [actorId, p.operationId])).rows[0];
      if (prior) {
        if (prior.operation_kind !== 'CONSULTATION_SAVE' || prior.meaning_fingerprint !== fp) throw new AuthError(409);
        if (prior.visit_id !== p.visitId || prior.committed_result?.visitId !== prior.visit_id) throw new AuthError(503);
        return { status: 'COMMITTED', result: structuredClone(prior.committed_result) };
      }
      const days = (await client.query(`SELECT clinic_day_id FROM public.clinic_days WHERE status='OPEN' FOR SHARE`)).rows;
      if (days.length !== 1) throw new AuthError(409);
      const visit = (await client.query(`SELECT v.visit_id, v.case_id, v.clinic_day_id, v.encounter_status, c.lifecycle_version
        FROM vip_clinical.visits v JOIN vip_clinical.cases c ON c.case_id=v.case_id WHERE v.visit_id=$1 FOR UPDATE OF v`, [p.visitId])).rows[0];
      if (!visit) throw new AuthError(404);
      if (visit.clinic_day_id !== days[0].clinic_day_id || visit.encounter_status !== 'WITH_DOCTOR') throw new AuthError(409);
      if ((await client.query('SELECT 1 FROM vip_clinical.visit_consultations WHERE visit_id=$1', [p.visitId])).rows.length) throw new AuthError(409);
      const at = new Date((await client.query('SELECT clock_timestamp() AS t')).rows[0].t).toISOString(), id = randomUUID();
      await client.query(`INSERT INTO vip_clinical.visit_consultations (consultation_id,visit_id,saved_by,saved_at,content,meaning_fingerprint) VALUES ($1,$2,$3,$4,$5::jsonb,$6)`,
        [id, p.visitId, actorId, at, JSON.stringify(p.content), fp]);
      const result = { consultationId: id, visitId: visit.visit_id, caseId: visit.case_id, clinicDayId: visit.clinic_day_id, savedBy: actorId, savedAt: at };
      await client.query(`INSERT INTO vip_clinical.operation_receipts (actor_id,operation_id,operation_kind,schema_version,meaning_fingerprint,case_id,visit_id,resulting_version,committed_result,recorded_at)
        VALUES ($1,$2,'CONSULTATION_SAVE',1,$3,$4,$5,$6,$7::jsonb,$8)`, [actorId, p.operationId, fp, visit.case_id, visit.visit_id, visit.lifecycle_version, JSON.stringify(result), at]);
      return { status: 'COMMITTED', result };
    });
  });
  const reviseHandler = exception => async request => {
    const p = parseRevise(request.body, exception);
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'CONSULTATION_REVISE', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const actorId = actor.actorIdentityReference, fp = reviseFingerprint(p);
      const prior = (await client.query('SELECT * FROM vip_clinical.operation_receipts WHERE actor_id=$1 AND operation_id=$2', [actorId, p.operationId])).rows[0];
      if (prior) {
        if (prior.operation_kind !== 'CONSULTATION_REVISE' || prior.meaning_fingerprint !== fp) throw new AuthError(409);
        if (prior.visit_id !== p.visitId || prior.committed_result?.visitId !== prior.visit_id) throw new AuthError(503);
        return { status: 'COMMITTED', result: structuredClone(prior.committed_result) };
      }
      // Three-day mode (the owner's choice): a revision is allowed while the Clinic Day is OPEN, and after the Doctor closes it until 72 full hours
      // from closed_at. Checked here, at access time, against the database clock (no UI timer). Later edits never move the deadline: it is anchored on closed_at.
      const visit = (await client.query(`SELECT v.visit_id, v.case_id, v.clinic_day_id, v.encounter_status, c.lifecycle_version, d.status AS day_status,
          (d.closed_at IS NOT NULL AND clock_timestamp() < d.closed_at + interval '72 hours') AS in_window
        FROM vip_clinical.visits v JOIN vip_clinical.cases c ON c.case_id=v.case_id JOIN public.clinic_days d ON d.clinic_day_id=v.clinic_day_id
        WHERE v.visit_id=$1 FOR UPDATE OF v FOR SHARE OF d`, [p.visitId])).rows[0];
      if (!visit) throw new AuthError(404);
      // Exit does not cut off correction rights (owner, 5:52 PM): WITH_DOCTOR or EXITED may be revised; AWAITING_DOCTOR has no consultation.
      if (!['WITH_DOCTOR', 'EXITED'].includes(visit.encounter_status)) throw new AuthError(409);
      // Normal path: day OPEN, or CLOSED inside the window. Exception path: only CLOSED and the window is over (clock at or past closed_at + 72h). Neither path accepts the other's state.
      const allowedNormal = visit.day_status === 'OPEN' || (visit.day_status === 'CLOSED' && visit.in_window === true);
      const allowedException = visit.day_status === 'CLOSED' && visit.in_window === false;
      if (exception ? !allowedException : !allowedNormal) throw new AuthError(409);
      const cur = await current(client, p.visitId);
      if (!cur) throw new AuthError(404);
      if (cur.revisionNo !== p.expectedRevision) throw new AuthError(409);
      const changed = changedFields(cur.content, p.content);
      if (!changed.length) throw new AuthError(400);
      const strong = changed.filter(k => STRONG.includes(k)).sort();
      if (strong.length) { if (p.strongConfirm !== true || JSON.stringify([...p.reviewedStrongFields].sort()) !== JSON.stringify(strong)) throw new AuthError(400); }
      else if (p.strongConfirm !== undefined || p.reviewedStrongFields.length) throw new AuthError(400);
      const at = new Date((await client.query('SELECT clock_timestamp() AS t')).rows[0].t).toISOString(), id = randomUUID(), no = cur.revisionNo + 1;
      await client.query(`INSERT INTO vip_clinical.consultation_revisions (revision_id,consultation_id,visit_id,revision_no,revised_by,revised_at,reason,content,changed_fields,strong_review,meaning_fingerprint,exception_necessity)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12)`, [id, cur.consultationId, p.visitId, no, actorId, at, p.reason, JSON.stringify(p.content), changed, strong.length > 0, fp, p.necessity ?? null]);
      const result = { revisionId: id, consultationId: cur.consultationId, visitId: visit.visit_id, caseId: visit.case_id, clinicDayId: visit.clinic_day_id, revisionNo: no, changedFields: changed, strongReview: strong.length > 0, exception: p.necessity !== undefined, revisedBy: actorId, revisedAt: at };
      await client.query(`INSERT INTO vip_clinical.operation_receipts (actor_id,operation_id,operation_kind,schema_version,meaning_fingerprint,case_id,visit_id,resulting_version,committed_result,recorded_at)
        VALUES ($1,$2,'CONSULTATION_REVISE',1,$3,$4,$5,$6,$7::jsonb,$8)`, [actorId, p.operationId, fp, visit.case_id, visit.visit_id, visit.lifecycle_version, JSON.stringify(result), at]);
      return { status: 'COMMITTED', result };
    });
  };
  scope.post('/visits/consultation/revise', { bodyLimit: 65536 }, reviseHandler(false));
  scope.post('/visits/consultation/revise-exception', { bodyLimit: 65536 }, reviseHandler(true));
  scope.get('/visits/:visitId/consultation', async request => {
    try { requireUuid(request.params.visitId); } catch { throw new AuthError(404); }
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'CONSULTATION_READ', undefined, async ({ client }) => {
      const c = await current(client, request.params.visitId);
      if (!c) throw new AuthError(404);
      // Derived from the Clinic Day and the database clock at read time (same rule as the revise routes); never a stored flag.
      const d = (await client.query(`SELECT d.status, (d.closed_at IS NOT NULL AND clock_timestamp() < d.closed_at + interval '72 hours') AS in_window
        FROM vip_clinical.visits v JOIN public.clinic_days d ON d.clinic_day_id=v.clinic_day_id WHERE v.visit_id=$1`, [request.params.visitId])).rows[0];
      const editPeriod = d?.status === 'OPEN' ? 'OPEN' : d?.status === 'CLOSED' && d.in_window === true ? 'WITHIN_72H' : 'EXPIRED';
      return { consultationId: c.consultationId, visitId: request.params.visitId, savedBy: c.by, savedAt: c.at, content: c.content, revisionNo: c.revisionNo, editPeriod };
    });
  });
  // Doctor-only list of a patient's Visits on CLOSED Clinic Days (the screens only show the open day's Visits, so this is the way back to an old Visit for the approved correction rules).
  // Same Doctor-only read operation as the cancelled-Visits list: a Nurse is refused (403). Cancelled Visits are not listed here (they have their own list). editPeriod is derived from the database clock.
  scope.get('/clinical/patients/:patientId/past-visits', async request => {
    const { patientId } = request.params;
    try { requireUuid(patientId); } catch { throw new AuthError(400); }
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'CASE_LIST_READ', undefined, async ({ client }) => {
      const rows = (await client.query(`SELECT v.visit_id, v.case_id, c.problem_summary, d.working_date::text AS working_date, v.encounter_status,
          (d.closed_at IS NOT NULL AND clock_timestamp() < d.closed_at + interval '72 hours') AS in_window,
          EXISTS (SELECT 1 FROM vip_clinical.visit_consultations k WHERE k.visit_id=v.visit_id) AS has_consultation,
          EXISTS (SELECT 1 FROM vip_clinical.prescriptions r WHERE r.visit_id=v.visit_id) AS has_prescription
        FROM vip_clinical.visits v JOIN vip_clinical.cases c ON c.case_id=v.case_id JOIN public.clinic_days d ON d.clinic_day_id=v.clinic_day_id
        WHERE c.patient_id=$1 AND d.status='CLOSED' AND v.encounter_status='EXITED' ORDER BY d.working_date DESC, v.visit_id LIMIT 200`, [patientId])).rows;
      return { pastVisits: rows.map(r => ({ visitId: r.visit_id, caseId: r.case_id, caseSummary: r.problem_summary, workingDate: r.working_date, editPeriod: r.in_window === true ? 'WITHIN_72H' : 'EXPIRED', hasConsultation: r.has_consultation, hasPrescription: r.has_prescription })) };
    });
  });
  scope.get('/visits/:visitId/consultation/history', async request => {
    try { requireUuid(request.params.visitId); } catch { throw new AuthError(404); }
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'CONSULTATION_READ', undefined, async ({ client }) => {
      const o = (await client.query('SELECT consultation_id, saved_by, saved_at, content FROM vip_clinical.visit_consultations WHERE visit_id=$1', [request.params.visitId])).rows[0];
      if (!o) throw new AuthError(404);
      const revs = (await client.query('SELECT revision_no, revised_by, revised_at, reason, content, changed_fields, strong_review, exception_necessity FROM vip_clinical.consultation_revisions WHERE visit_id=$1 ORDER BY revision_no', [request.params.visitId])).rows;
      return { visitId: request.params.visitId, consultationId: o.consultation_id,
        revisions: [{ revisionNo: 0, by: o.saved_by, at: new Date(o.saved_at).toISOString(), reason: null, changedFields: [], strongReview: false, exception: false, necessity: null, content: o.content },
          ...revs.map(r => ({ revisionNo: r.revision_no, by: r.revised_by, at: new Date(r.revised_at).toISOString(), reason: r.reason, changedFields: r.changed_fields, strongReview: r.strong_review, exception: r.exception_necessity !== null, necessity: r.exception_necessity, content: r.content }))] };
    });
  });
}
module.exports = { registerConsultationRoutes, normalize };
