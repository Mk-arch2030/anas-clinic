'use strict';
// Read-only operational view for a Doctor-delegated Nurse (capability OPERATIONAL_VIEW, explicit and revocable).
// Scope approved by the owner: patients by name or CPN (name + CPN only), a patient's open cases (title + opened date only),
// and today's pending arrivals (patient name, CPN, grade, the patient's own words). No age, phone, profession, history,
// allergies, medications, visits, prescriptions or other days. Every route needs an OPEN Clinic Day.
const { AuthError } = require('../auth/errors');
const { CAPABILITIES } = require('../auth/authorization');
const { requireUuid } = require('../persistence/clinical-foundation');
const { ClinicalReadRepository } = require('../persistence/clinical-read-repository');
const { ArrivalRepository } = require('../persistence/arrival-repository');
const { searchInput } = require('../persistence/patient-search');
async function needOpenDay(client) {
  const days = (await client.query(`SELECT clinic_day_id FROM public.clinic_days WHERE status='OPEN'`)).rows;
  if (days.length !== 1) throw new AuthError(409);
}
function registerOperationalRoutes(scope, { auth, cookieToken }) {
  const read = (url, work) => scope.get(url, async request => auth.withAuthorized(cookieToken(request.headers.cookie), 'OPERATIONAL_VIEW', undefined,
    async ({ client }) => { await needOpenDay(client); return work(client, request); }));
  read('/operational/patients', async (client, request) => {
    const { mode, value } = searchInput(request.query);
    const predicate = mode === 'cpn' ? 'clinic_patient_number = $1' : 'strpos(lower(name), lower($1)) > 0';
    const rows = (await client.query(`SELECT patient_id, clinic_patient_number, name FROM public.patients WHERE ${predicate}
      ORDER BY lower(name), clinic_patient_number, patient_id LIMIT 26`, [value])).rows;
    return { patients: rows.slice(0, 25).map(r => ({ patientId: r.patient_id, name: r.name, patientNumber: r.clinic_patient_number })), hasMore: rows.length > 25 };
  });
  read('/operational/patients/:patientId/cases', async (client, request) => {
    try { requireUuid(request.params.patientId); } catch { throw new AuthError(400); }
    return { cases: (await new ClinicalReadRepository(client).casesForPatient(request.params.patientId)).filter(c => c.lifecycle === 'OPEN')
      .map(c => ({ caseId: c.case_id, title: c.problem_summary, openedAt: new Date(c.created_at).toISOString() })) };
  });
  read('/operational/arrivals/pending', async client => ({ arrivals: (await new ArrivalRepository(client).pending()).map(r => ({ arrivalId: r.arrival_id, patientId: r.patient_id,
    patientName: r.patient_name, patientNumber: r.clinic_patient_number, arrivalCondition: r.arrival_condition, patientWords: r.patient_words,
    recordedAt: new Date(r.recorded_at).toISOString() })) }));
  // Stage C2: counter summary. Names + CPN + a two-value status for today's visits that are not exited or cancelled, and a count of today's exited visits. Read only; no consultation content, no saved flag.
  read('/operational/counter', async client => {
    const day = (await client.query(`SELECT clinic_day_id FROM public.clinic_days WHERE status='OPEN'`)).rows[0];
    const rows = (await client.query(`SELECT v.visit_id, v.encounter_status, p.name, p.clinic_patient_number
      FROM vip_clinical.visits v JOIN vip_clinical.cases c ON c.case_id=v.case_id JOIN public.patients p ON p.patient_id=c.patient_id
      WHERE v.clinic_day_id=$1 AND v.encounter_status IN ('AWAITING_DOCTOR','WITH_DOCTOR') ORDER BY lower(p.name), v.visit_id LIMIT 200`, [day.clinic_day_id])).rows;
    const done = (await client.query(`SELECT count(*)::int AS n FROM vip_clinical.visits WHERE clinic_day_id=$1 AND encounter_status='EXITED'`, [day.clinic_day_id])).rows[0];
    return { dayOpen: true, inExam: rows.map(r => ({ visitId: r.visit_id, patientName: r.name, patientNumber: r.clinic_patient_number, status: r.encounter_status })), doneToday: done.n };
  });
  // Stage C1: the signed-in actor's own capabilities, so the counter can hide what is not delegated. Read only, no Clinic Day needed, only the actor's OWN row.
  scope.get('/me/capabilities', async request => auth.withAuthorized(cookieToken(request.headers.cookie), 'SELF_CAPABILITIES_READ', undefined, async ({ actor, client }) => {
    if (actor.role === 'Doctor') return { role: 'Doctor', capabilities: [...CAPABILITIES] };
    const row = (await client.query('SELECT capabilities FROM vip_auth.delegations WHERE nurse_id = $1', [actor.actorIdentityReference])).rows[0];
    const list = row && Array.isArray(row.capabilities) ? row.capabilities.filter(c => CAPABILITIES.includes(c)) : [];
    return { role: 'Nurse', capabilities: [...new Set(list)].sort() };
  }));
}
module.exports = { registerOperationalRoutes };
