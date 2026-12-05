'use strict';
// Only the authenticated outer transaction owns commit/rollback.
class VisitStartRepository {
  constructor(client) { this.client = client; }
  async receipt(actorId, operationId) {
    return (await this.client.query(`SELECT * FROM vip_clinical.operation_receipts WHERE actor_id=$1 AND operation_id=$2`, [actorId, operationId])).rows[0];
  }
  async openDay() {
    return (await this.client.query(`SELECT clinic_day_id FROM public.clinic_days WHERE status='OPEN' FOR SHARE`)).rows;
  }
  async arrival(arrivalId) {
    return (await this.client.query(`SELECT arrival_id, patient_id, clinic_day_id, arrival_condition, patient_words
      FROM vip_clinical.arrivals WHERE arrival_id=$1 FOR KEY SHARE`, [arrivalId])).rows[0];
  }
  async arrivalUsed(arrivalId) {
    return (await this.client.query('SELECT visit_id FROM vip_clinical.visit_arrivals WHERE arrival_id=$1', [arrivalId])).rows[0];
  }
  // The Visit that holds this Case's day slot. A Visit releases the slot when it is CANCELLED, or when it
  // EXITED without an authorized prescription (migration 023, owner decision Dec 5): that patient is not left
  // with a dead end, and a replacement Visit is a new row with its own unused arrival.
  async caseDayVisit(caseId, clinicDayId) {
    return (await this.client.query('SELECT visit_id FROM vip_clinical.visits WHERE case_id=$1 AND clinic_day_id=$2 AND encounter_status <> \'CANCELLED\' AND blocks_replacement', [caseId, clinicDayId])).rows[0];
  }
  async openCase(caseId) {
    return (await this.client.query(`SELECT case_id, patient_id, lifecycle, lifecycle_version
      FROM vip_clinical.cases WHERE case_id=$1 FOR SHARE`, [caseId])).rows[0];
  }
  async nurseCapabilities(nurseId) {
    return (await this.client.query('SELECT capabilities FROM vip_auth.delegations WHERE nurse_id=$1 FOR SHARE', [nurseId])).rows[0];
  }
  async start(visitId, caseId, clinicDayId, actorId, arrival, operationId) {
    const row = (await this.client.query(`INSERT INTO vip_clinical.visits
      (visit_id,case_id,clinic_day_id,recorded_by,recorded_at,arrival_confirmed,arrival_condition,current_complaint,
       visit_type,type_confirmed_by,encounter_status,protection_state,operation_id)
      VALUES ($1,$2,$3,$4,clock_timestamp(),TRUE,$5,$6,'Visit & Consultation',$4,'AWAITING_DOCTOR','OPEN',$7)
      RETURNING visit_id,recorded_at`, [visitId, caseId, clinicDayId, actorId, arrival.arrival_condition, arrival.patient_words, operationId])).rows[0];
    await this.client.query('INSERT INTO vip_clinical.visit_arrivals(visit_id,arrival_id) VALUES ($1,$2)', [visitId, arrival.arrival_id]);
    return row;
  }
  async saveReceipt(actorId, operationId, fingerprint, caseId, visitId, version, result) {
    await this.client.query(`INSERT INTO vip_clinical.operation_receipts
      (actor_id,operation_id,operation_kind,schema_version,meaning_fingerprint,case_id,visit_id,
       resulting_version,committed_result,recorded_at)
      VALUES ($1,$2,'VISIT_START',1,$3,$4,$5,$6,$7::jsonb,$8)`,
    [actorId, operationId, fingerprint, caseId, visitId, version, JSON.stringify(result), result.startedAt]);
  }
}
module.exports = { VisitStartRepository };
