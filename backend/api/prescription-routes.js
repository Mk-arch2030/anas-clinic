'use strict';
// Doctor-only Prescription for one Visit (scope note only; authority is not recorded in code). The first prescription (version 1) is drafted and authorized WITH_DOCTOR on the OPEN Clinic Day (provisional rule). Corrections (version >= 2) may also be made on an EXITED Visit: normal while the day is OPEN or CLOSED inside 72 hours of closed_at, exceptional (reason, necessity, typed sentence) afterwards.
// Authorization freezes the content and keeps an issuance snapshot of the five personal fields, CPN and derived age; reads of an authorized prescription return that snapshot, never the live patient.
// A draft needs only a medication name per item; AUTHORIZING needs at least one medication with name, dose, frequency and duration.
// Printed output (owner decision, relayed by the main agent Dec 5 5:10 PM): a certified sheet of an AUTHORIZED version only, carrying the physician name, role, authorization time and that version's content
// fingerprint. No signature line, no credentials, no licence line. The optional redFlags key is part of the version content, so it is versioned and fingerprinted like every other key.
// NOT decided and NOT here: cancel/replace.
const { createHash, randomUUID } = require('node:crypto');
const { AuthError } = require('../auth/errors');
const { requireUuid } = require('../persistence/clinical-foundation');
const isObj = v => v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const keysIn = (o, a) => Object.keys(o).every(k => a.includes(k));
const text = v => { if (typeof v !== 'string' || v.includes('\0') || v.length > 4000) throw new AuthError(400); const t = v.trim(); return t || undefined; };
const ITEM = ['medication', 'dose', 'frequency', 'duration', 'route', 'notes'];
function normalize(c) {
  if (!isObj(c) || !keysIn(c, ['items', 'counseling', 'patientInstructions', 'redFlags'])) throw new AuthError(400);
  const out = {};
  if (c.items !== undefined) {
    if (!Array.isArray(c.items) || c.items.length > 50) throw new AuthError(400);
    out.items = c.items.map(i => {
      if (!isObj(i) || !keysIn(i, ITEM) || i.medication === undefined) throw new AuthError(400);
      const r = {}; for (const k of ITEM) if (i[k] !== undefined) { const t = text(i[k]); if (t) r[k] = t; }
      if (!r.medication) throw new AuthError(400);
      return r;
    });
    if (!out.items.length) delete out.items;
  }
  for (const k of ['counseling', 'patientInstructions', 'redFlags']) if (c[k] !== undefined) { const t = text(c[k]); if (t) out[k] = t; }
  if (!Object.keys(out).length) throw new AuthError(400);
  return Object.fromEntries(['items', 'counseling', 'patientInstructions', 'redFlags'].filter(k => out[k] !== undefined).map(k => [k, out[k]]));
}
// An authorized prescription needs at least one medication, each with a name, dose, frequency and duration (Owner decision, Nov 26 12:16 AM WhatsApp). Drafts may be incomplete; the database holds the same rule as a CHECK (migration 021).
const itemComplete = i => ['medication', 'dose', 'frequency', 'duration'].every(k => typeof i?.[k] === 'string' && i[k].trim() !== '');
const contentComplete = c => Array.isArray(c?.items) && c.items.length > 0 && c.items.every(itemComplete);
const ids = (b, extra) => { try { requireUuid(b.operationId); requireUuid(b.visitId); } catch { throw new AuthError(400); } };
const fp = (kind, parts) => createHash('sha256').update(JSON.stringify([kind, ...parts])).digest('hex');
// jsonb does not keep key order: fingerprints and comparisons use sorted keys.
const canon = v => Array.isArray(v) ? v.map(canon) : (v && typeof v === 'object') ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v;
const contentFp = (visitId, content) => fp('VIP_RX_CONTENT_V1', [visitId, canon(content)]);
const ageOn = (dob, now) => { if (!dob) return null; const d = new Date(dob + 'T00:00:00Z'), n = new Date(now); let a = n.getUTCFullYear() - d.getUTCFullYear(); if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) a--; return a; };

function registerPrescriptionRoutes(scope, { auth, cookieToken }) {
  async function replay(client, actorId, p, kind, f) {
    const prior = (await client.query('SELECT * FROM vip_clinical.prescription_operations WHERE actor_id=$1 AND operation_id=$2', [actorId, p.operationId])).rows[0];
    if (!prior) return undefined;
    if (prior.operation_kind !== kind || prior.meaning_fingerprint !== f) throw new AuthError(409);
    return { status: 'COMMITTED', result: structuredClone(prior.committed_result) };
  }
  // Locks the Visit row and the Clinic Day row of THAT Visit; the caller applies the rule for the operation (initial prescription vs correction).
  async function lockVisit(client, visitId) {
    const v = (await client.query(`SELECT v.visit_id, v.clinic_day_id, v.encounter_status, c.patient_id, d.status AS day_status,
        (d.closed_at IS NOT NULL AND clock_timestamp() < d.closed_at + interval '72 hours') AS in_window
      FROM vip_clinical.visits v JOIN vip_clinical.cases c ON c.case_id=v.case_id JOIN public.clinic_days d ON d.clinic_day_id=v.clinic_day_id
      WHERE v.visit_id=$1 FOR UPDATE OF v FOR SHARE OF d`, [visitId])).rows[0];
    if (!v) throw new AuthError(404);
    return v;
  }
  // First prescription (version 1) and its draft: unchanged provisional rule, WITH_DOCTOR on the OPEN day.
  const initialGate = v => { if (v.encounter_status !== 'WITH_DOCTOR' || v.day_status !== 'OPEN') throw new AuthError(409); };
  // Corrections (version >= 2): the Visit may be WITH_DOCTOR or EXITED (Exit does not cut off correction rights). Normal while the day is OPEN or CLOSED inside 72 hours of closed_at (database clock);
  // exceptional only when CLOSED and that period is over. A pending version keeps the path it was created on.
  const correctionState = v => v.day_status === 'OPEN' ? 'OPEN' : v.day_status === 'CLOSED' && v.in_window === true ? 'WITHIN_72H' : 'EXPIRED';
  const correctionGate = (v, exceptionalRow) => {
    if (!['WITH_DOCTOR', 'EXITED'].includes(v.encounter_status)) throw new AuthError(409);
    const st = correctionState(v);
    if (exceptionalRow ? st !== 'EXPIRED' : st === 'EXPIRED') throw new AuthError(409);
  };
  const gateFor = (v, rx) => (!rx || rx.version === 1) ? initialGate(v) : correctionGate(v, rx.exception_necessity !== null && rx.exception_necessity !== undefined);
  const EXCEPTION_PHRASES = ['أراجع التغييرات وأؤكد التصحيح الاستثنائي بعد انتهاء المهلة', 'I reviewed the changes and confirm this exceptional correction after the edit period'];
  const record = (client, actorId, p, kind, f, result, at) => client.query(`INSERT INTO vip_clinical.prescription_operations (actor_id,operation_id,operation_kind,meaning_fingerprint,committed_result,recorded_at) VALUES ($1,$2,$3,$4,$5::jsonb,$6)`,
    [actorId, p.operationId, kind, f, JSON.stringify(result), at]);
  const now = async client => new Date((await client.query('SELECT clock_timestamp() AS t')).rows[0].t).toISOString();

  scope.post('/visits/prescription/draft', { bodyLimit: 65536 }, async request => {
    const b = request.body;
    if (!isObj(b) || !keysIn(b, ['operationId', 'visitId', 'expectedVersion', 'expectedRevision', 'prescription']) || ['operationId', 'visitId', 'prescription'].some(k => !Object.hasOwn(b, k))) throw new AuthError(400);
    ids(b);
    if (b.expectedRevision !== undefined && (!Number.isInteger(b.expectedRevision) || b.expectedRevision < 1 || b.expectedRevision > 100000)) throw new AuthError(400);
    if (b.expectedVersion !== undefined && (!Number.isInteger(b.expectedVersion) || b.expectedVersion < 1 || b.expectedVersion > 1000)) throw new AuthError(400);
    if ((b.expectedVersion === undefined) !== (b.expectedRevision === undefined)) throw new AuthError(400);
    const p = { operationId: b.operationId, visitId: b.visitId, expectedVersion: b.expectedVersion ?? null, expectedRevision: b.expectedRevision ?? null, content: normalize(b.prescription) };
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'PRESCRIPTION_SAVE_DRAFT', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const actorId = actor.actorIdentityReference, f = fp('VIP_RX_DRAFT_V2', [p.visitId, p.expectedVersion, p.expectedRevision, p.content]);
      const r0 = await replay(client, actorId, p, 'PRESCRIPTION_SAVE_DRAFT', f); if (r0) return r0;
      const lv = await lockVisit(client, p.visitId);
      const at = await now(client);
      const cur = (await client.query('SELECT prescription_id, revision, version, exception_necessity FROM vip_clinical.prescriptions WHERE visit_id=$1 ORDER BY version DESC LIMIT 1 FOR UPDATE', [p.visitId])).rows[0];
      gateFor(lv, cur);
      let result;
      if (!cur) {
        if (p.expectedRevision !== null || p.expectedVersion !== null) throw new AuthError(409);
        const id = randomUUID();
        await client.query(`INSERT INTO vip_clinical.prescriptions (prescription_id,visit_id,content,created_by,created_at,updated_by,updated_at) VALUES ($1,$2,$3::jsonb,$4,$5,$4,$5)`, [id, p.visitId, JSON.stringify(p.content), actorId, at]);
        result = { prescriptionId: id, visitId: p.visitId, version: 1, revision: 1, status: 'DRAFT', savedAt: at };
      } else {
        if ((await client.query('SELECT 1 FROM vip_clinical.prescription_authorizations WHERE prescription_id=$1', [cur.prescription_id])).rows.length) throw new AuthError(409);
        if (p.expectedVersion !== cur.version || p.expectedRevision !== cur.revision) throw new AuthError(409);
        await client.query(`UPDATE vip_clinical.prescriptions SET content=$2::jsonb, revision=revision+1, updated_by=$3, updated_at=$4 WHERE prescription_id=$1`, [cur.prescription_id, JSON.stringify(p.content), actorId, at]);
        result = { prescriptionId: cur.prescription_id, visitId: p.visitId, version: cur.version, revision: cur.revision + 1, status: 'DRAFT', savedAt: at };
      }
      await record(client, actorId, p, 'PRESCRIPTION_SAVE_DRAFT', f, result, at);
      return { status: 'COMMITTED', result };
    });
  });

  scope.post('/visits/prescription/authorize', { bodyLimit: 4096 }, async request => {
    const b = request.body;
    if (!isObj(b) || !keysIn(b, ['operationId', 'visitId', 'expectedVersion', 'expectedRevision', 'confirm']) || Object.keys(b).length !== 5) throw new AuthError(400);
    ids(b);
    if (!Number.isInteger(b.expectedRevision) || b.expectedRevision < 1 || b.expectedRevision > 100000 || !Number.isInteger(b.expectedVersion) || b.expectedVersion < 1 || b.expectedVersion > 1000 || b.confirm !== true) throw new AuthError(400);
    const p = { operationId: b.operationId, visitId: b.visitId, expectedVersion: b.expectedVersion, expectedRevision: b.expectedRevision };
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'PRESCRIPTION_AUTHORIZE', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const actorId = actor.actorIdentityReference, f = fp('VIP_RX_AUTHORIZE_V2', [p.visitId, p.expectedVersion, p.expectedRevision]);
      const r0 = await replay(client, actorId, p, 'PRESCRIPTION_AUTHORIZE', f); if (r0) return r0;
      const v = await lockVisit(client, p.visitId);
      const rx = (await client.query('SELECT prescription_id, version, revision, content, exception_necessity FROM vip_clinical.prescriptions WHERE visit_id=$1 ORDER BY version DESC LIMIT 1 FOR UPDATE', [p.visitId])).rows[0];
      if (rx) gateFor(v, rx);
      if (!rx || rx.version !== p.expectedVersion || rx.revision !== p.expectedRevision) throw new AuthError(409);
      if ((await client.query('SELECT 1 FROM vip_clinical.prescription_authorizations WHERE prescription_id=$1', [rx.prescription_id])).rows.length) throw new AuthError(409);
      if (!contentComplete(rx.content)) throw new AuthError(400);
      // The patient row is locked for the snapshot: a concurrent personal edit either commits before (and is in the snapshot) or after (and is not).
      const pt = (await client.query(`SELECT patient_id, clinic_patient_number, name, date_of_birth::text AS date_of_birth, profession, phone, gender FROM public.patients WHERE patient_id=$1 FOR SHARE`, [v.patient_id])).rows[0];
      if (!pt) throw new AuthError(404);
      const at = await now(client);
      const snapshot = { patientId: pt.patient_id, clinicPatientNumber: pt.clinic_patient_number, name: pt.name, dateOfBirth: pt.date_of_birth, profession: pt.profession, phone: pt.phone, gender: pt.gender };
      await client.query(`INSERT INTO vip_clinical.prescription_authorizations (prescription_id,authorized_by,authorized_at,authorized_revision,content,content_fingerprint,patient_snapshot,age_years_at_issuance) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7::jsonb,$8)`,
        [rx.prescription_id, actorId, at, rx.revision, JSON.stringify(rx.content), contentFp(p.visitId, rx.content), JSON.stringify(snapshot), ageOn(pt.date_of_birth, at)]);
      const result = { prescriptionId: rx.prescription_id, visitId: p.visitId, version: rx.version, revision: rx.revision, status: 'AUTHORIZED', authorizedBy: actorId, authorizedAt: at };
      await record(client, actorId, p, 'PRESCRIPTION_AUTHORIZE', f, result, at);
      return { status: 'COMMITTED', result };
    });
  });

  // A correction of an authorized prescription: version n+1, unauthorized, built from the content sent (the UI prefills it from the latest authorized version). The original stays retained unchanged.
  // Normal route: day OPEN, or CLOSED inside 72 hours of closed_at. Exception route: only CLOSED and past that period; it needs a written reason, a necessity and the typed acknowledgement, which are stored on the new version.
  const newVersionHandler = exception => async request => {
    const b = request.body, req = ['operationId', 'visitId', 'expectedVersion', 'prescription', ...(exception ? ['reason', 'necessity', 'acknowledgement'] : [])];
    if (!isObj(b) || !keysIn(b, req) || Object.keys(b).length !== req.length) throw new AuthError(400);
    ids(b);
    if (!Number.isInteger(b.expectedVersion) || b.expectedVersion < 1 || b.expectedVersion > 999) throw new AuthError(400);
    const p = { operationId: b.operationId, visitId: b.visitId, expectedVersion: b.expectedVersion, content: normalize(b.prescription) };
    if (exception) {
      p.reason = text(b.reason); p.necessity = text(b.necessity);
      if (!p.reason || !p.necessity || typeof b.acknowledgement !== 'string' || !EXCEPTION_PHRASES.includes(b.acknowledgement.trim())) throw new AuthError(400);
    }
    const kind = exception ? 'PRESCRIPTION_NEW_VERSION_EXCEPTION' : 'PRESCRIPTION_NEW_VERSION';
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'PRESCRIPTION_NEW_VERSION', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const actorId = actor.actorIdentityReference, f = exception ? fp('VIP_RX_NEW_VERSION_EXCEPTION_V1', [p.visitId, p.expectedVersion, p.content, p.reason, p.necessity]) : fp('VIP_RX_NEW_VERSION_V1', [p.visitId, p.expectedVersion, p.content]);
      const r0 = await replay(client, actorId, p, kind, f); if (r0) return r0;
      const lv = await lockVisit(client, p.visitId);
      correctionGate(lv, exception);
      const cur = (await client.query(`SELECT p.prescription_id, p.version, a.content AS a_content FROM vip_clinical.prescriptions p LEFT JOIN vip_clinical.prescription_authorizations a ON a.prescription_id=p.prescription_id
        WHERE p.visit_id=$1 ORDER BY p.version DESC LIMIT 1 FOR UPDATE OF p`, [p.visitId])).rows[0];
      if (!cur || !cur.a_content || cur.version !== p.expectedVersion) throw new AuthError(409);
      if (contentFp(p.visitId, cur.a_content) === contentFp(p.visitId, p.content)) throw new AuthError(400);
      const at = await now(client), id = randomUUID();
      await client.query(`INSERT INTO vip_clinical.prescriptions (prescription_id,visit_id,version,based_on_version,content,created_by,created_at,updated_by,updated_at,exception_reason,exception_necessity) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$6,$7,$8,$9)`,
        [id, p.visitId, cur.version + 1, cur.version, JSON.stringify(p.content), actorId, at, p.reason ?? null, p.necessity ?? null]);
      const result = { prescriptionId: id, visitId: p.visitId, version: cur.version + 1, revision: 1, status: 'DRAFT', exception: !!exception, savedAt: at };
      await record(client, actorId, p, kind, f, result, at);
      return { status: 'COMMITTED', result };
    });
  };
  // A pending unauthorized correction draft (version 2 or later) whose normal edit period has ended is continued through the exceptional path:
  // reason, necessity and the typed acknowledgement are stored on that same draft; nothing is authorized here and the authorized original is untouched.
  scope.post('/visits/prescription/continue-exception', { bodyLimit: 8192 }, async request => {
    const b = request.body, req = ['operationId', 'visitId', 'expectedVersion', 'expectedRevision', 'reason', 'necessity', 'acknowledgement'];
    if (!isObj(b) || !keysIn(b, req) || Object.keys(b).length !== req.length) throw new AuthError(400);
    ids(b);
    if (!Number.isInteger(b.expectedVersion) || b.expectedVersion < 2 || b.expectedVersion > 999 || !Number.isInteger(b.expectedRevision) || b.expectedRevision < 1 || b.expectedRevision > 100000) throw new AuthError(400);
    const p = { operationId: b.operationId, visitId: b.visitId, expectedVersion: b.expectedVersion, expectedRevision: b.expectedRevision, reason: text(b.reason), necessity: text(b.necessity) };
    if (!p.reason || !p.necessity || typeof b.acknowledgement !== 'string' || !EXCEPTION_PHRASES.includes(b.acknowledgement.trim())) throw new AuthError(400);
    const kind = 'PRESCRIPTION_CONTINUE_EXCEPTION';
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'PRESCRIPTION_NEW_VERSION', request.headers['x-csrf-token'], async ({ actor, client }) => {
      const actorId = actor.actorIdentityReference, f = fp('VIP_RX_CONTINUE_EXCEPTION_V1', [p.visitId, p.expectedVersion, p.expectedRevision, p.reason, p.necessity]);
      const r0 = await replay(client, actorId, p, kind, f); if (r0) return r0;
      const lv = await lockVisit(client, p.visitId);
      if (correctionState(lv) !== 'EXPIRED' || !['WITH_DOCTOR', 'EXITED'].includes(lv.encounter_status)) throw new AuthError(409);
      const cur = (await client.query('SELECT prescription_id, version, revision, exception_necessity FROM vip_clinical.prescriptions WHERE visit_id=$1 ORDER BY version DESC LIMIT 1 FOR UPDATE', [p.visitId])).rows[0];
      if (!cur || cur.version < 2 || cur.exception_necessity !== null || cur.version !== p.expectedVersion || cur.revision !== p.expectedRevision) throw new AuthError(409);
      if ((await client.query('SELECT 1 FROM vip_clinical.prescription_authorizations WHERE prescription_id=$1', [cur.prescription_id])).rows.length) throw new AuthError(409);
      const at = await now(client);
      await client.query('UPDATE vip_clinical.prescriptions SET exception_reason=$2, exception_necessity=$3, revision=revision+1, updated_by=$4, updated_at=$5 WHERE prescription_id=$1', [cur.prescription_id, p.reason, p.necessity, actorId, at]);
      const result = { prescriptionId: cur.prescription_id, visitId: p.visitId, version: cur.version, revision: cur.revision + 1, status: 'DRAFT', savedAt: at };
      await record(client, actorId, p, kind, f, result, at);
      return { status: 'COMMITTED', result };
    });
  });
  scope.post('/visits/prescription/new-version', { bodyLimit: 65536 }, newVersionHandler(false));
  scope.post('/visits/prescription/new-version-exception', { bodyLimit: 65536 }, newVersionHandler(true));

  // Reads (and reprints) of an authorized prescription use the stored content and the issuance snapshot only. The top-level fields describe the LATEST version; history lists every authorized version.
  // Doctor-only reminder list (information only; nothing is authorized, completed, sent or stored here). It lists unauthorized correction drafts (version 2 or later) of Visits on CLOSED Clinic Days whose 72-hour edit period is over,
  // and only while a Clinic Day that was OPENED at or after that expiry is open now (the first clinic opening after the expiry). The 72-hour protection itself is not changed by this route.
  // Initial (version 1) drafts left on closed days are not listed; their number is returned so the screen can say they are not covered.
  scope.get('/visits/prescription/pending-corrections', async request => {
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'CASE_LIST_READ', undefined, async ({ client }) => {
      const rows = (await client.query(`SELECT v.visit_id, c.patient_id, pt.clinic_patient_number, c.problem_summary, d.working_date::text AS working_date, p.version, (p.exception_necessity IS NOT NULL) AS exception_started,
          (d.closed_at + interval '72 hours') AS expired_at
        FROM vip_clinical.prescriptions p JOIN vip_clinical.visits v ON v.visit_id=p.visit_id JOIN vip_clinical.cases c ON c.case_id=v.case_id JOIN public.patients pt ON pt.patient_id=c.patient_id JOIN public.clinic_days d ON d.clinic_day_id=v.clinic_day_id
        WHERE p.version > 1 AND v.encounter_status <> 'CANCELLED' AND d.status='CLOSED' AND d.closed_at IS NOT NULL AND clock_timestamp() >= d.closed_at + interval '72 hours'
          AND p.version = (SELECT max(p2.version) FROM vip_clinical.prescriptions p2 WHERE p2.visit_id=p.visit_id)
          AND NOT EXISTS (SELECT 1 FROM vip_clinical.prescription_authorizations a WHERE a.prescription_id=p.prescription_id)
          AND EXISTS (SELECT 1 FROM public.clinic_days o WHERE o.status='OPEN' AND o.opened_at >= d.closed_at + interval '72 hours')
        ORDER BY d.working_date, v.visit_id LIMIT 100`)).rows;
      const ini = (await client.query(`SELECT count(*)::int AS n FROM vip_clinical.prescriptions p JOIN vip_clinical.visits v ON v.visit_id=p.visit_id JOIN public.clinic_days d ON d.clinic_day_id=v.clinic_day_id
        WHERE p.version = 1 AND v.encounter_status <> 'CANCELLED' AND d.status='CLOSED' AND NOT EXISTS (SELECT 1 FROM vip_clinical.prescription_authorizations a WHERE a.prescription_id=p.prescription_id)`)).rows[0].n;
      return { pendingCorrections: rows.map(r => ({ visitId: r.visit_id, patientId: r.patient_id, patientNumber: r.clinic_patient_number, caseSummary: r.problem_summary, workingDate: r.working_date, version: r.version, exceptionStarted: r.exception_started, expiredAt: new Date(r.expired_at).toISOString() })), initialDraftsNotCovered: ini };
    });
  });
  scope.get('/visits/:visitId/prescription', async request => {
    try { requireUuid(request.params.visitId); } catch { throw new AuthError(404); }
    return auth.withAuthorized(cookieToken(request.headers.cookie), 'PRESCRIPTION_READ', undefined, async ({ client }) => {
      const rows = (await client.query(`SELECT p.prescription_id, p.version, p.based_on_version, p.revision, p.content, p.updated_at, p.exception_reason, p.exception_necessity, a.authorized_by, a.authorized_at, a.content AS a_content, a.content_fingerprint, a.patient_snapshot, a.age_years_at_issuance
        FROM vip_clinical.prescriptions p LEFT JOIN vip_clinical.prescription_authorizations a ON a.prescription_id=p.prescription_id WHERE p.visit_id=$1 ORDER BY p.version`, [request.params.visitId])).rows;
      if (!rows.length) throw new AuthError(404);
      const full = r => ({ prescriptionId: r.prescription_id, visitId: request.params.visitId, version: r.version, status: 'AUTHORIZED', revision: r.revision, content: r.a_content, authorizedBy: r.authorized_by, authorizedAt: new Date(r.authorized_at).toISOString(),
        contentFingerprint: r.content_fingerprint, issuance: { patient: r.patient_snapshot, ageYears: r.age_years_at_issuance }, exception: r.exception_necessity !== null, exceptionReason: r.exception_reason, exceptionNecessity: r.exception_necessity });
      const history = rows.filter(r => r.authorized_by).map(full), r = rows[rows.length - 1];
      const latest = r.authorized_by ? full(r) : { prescriptionId: r.prescription_id, visitId: request.params.visitId, version: r.version, basedOnVersion: r.based_on_version, status: 'DRAFT', revision: r.revision, content: r.content, updatedAt: new Date(r.updated_at).toISOString(), exception: r.exception_necessity !== null, exceptionReason: r.exception_reason, exceptionNecessity: r.exception_necessity };
      // Derived from the Clinic Day and the database clock at read time (same rule as consultation); never a stored flag.
      const d = (await client.query(`SELECT d.status, (d.closed_at IS NOT NULL AND clock_timestamp() < d.closed_at + interval '72 hours') AS in_window FROM vip_clinical.visits v JOIN public.clinic_days d ON d.clinic_day_id=v.clinic_day_id WHERE v.visit_id=$1`, [request.params.visitId])).rows[0];
      const editPeriod = d?.status === 'OPEN' ? 'OPEN' : d?.status === 'CLOSED' && d.in_window === true ? 'WITHIN_72H' : 'EXPIRED';
      return { ...latest, history, editPeriod };
    });
  });
}
module.exports = { registerPrescriptionRoutes };
