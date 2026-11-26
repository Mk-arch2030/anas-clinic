'use strict';
// Only the authenticated outer transaction owns commit/rollback.
class ArrivalRepository {
  constructor(client) { this.client = client; }
  async existing(actorId, operationId) {
    return (await this.client.query(`SELECT arrival_id, patient_id, clinic_day_id, recorded_by, recorded_at,
      arrival_condition, patient_words, meaning_fingerprint FROM vip_clinical.arrivals
      WHERE recorded_by=$1 AND operation_id=$2`, [actorId, operationId])).rows[0];
  }
  async openDay() {
    return (await this.client.query(`SELECT clinic_day_id FROM public.clinic_days
      WHERE status='OPEN' FOR SHARE`)).rows;
  }
  async patient(patientId) {
    return (await this.client.query('SELECT patient_id FROM public.patients WHERE patient_id=$1 FOR KEY SHARE', [patientId])).rows[0];
  }
  async nurseCapabilities(nurseId) {
    return (await this.client.query('SELECT capabilities FROM vip_auth.delegations WHERE nurse_id=$1 FOR SHARE', [nurseId])).rows[0];
  }
  // Arrivals of the OPEN day that no Visit has started from yet. Operational intake fields only.
  async pending() {
    return (await this.client.query(`SELECT a.arrival_id, a.patient_id, p.name AS patient_name, p.clinic_patient_number,
      a.arrival_condition, a.patient_words, a.recorded_at, a.recorded_by
      FROM vip_clinical.arrivals a
      JOIN public.clinic_days d ON d.clinic_day_id=a.clinic_day_id AND d.status='OPEN'
      JOIN public.patients p ON p.patient_id=a.patient_id
      LEFT JOIN vip_clinical.visit_arrivals va ON va.arrival_id=a.arrival_id
      WHERE va.arrival_id IS NULL ORDER BY a.recorded_at, a.arrival_id`)).rows;
  }
  async record(arrivalId, patientId, clinicDayId, actorId, condition, words, operationId, fingerprint) {
    return (await this.client.query(`INSERT INTO vip_clinical.arrivals
      (arrival_id,patient_id,clinic_day_id,recorded_by,recorded_at,arrival_condition,patient_words,operation_id,meaning_fingerprint)
      VALUES ($1,$2,$3,$4,clock_timestamp(),$5,$6,$7,$8)
      RETURNING arrival_id,patient_id,clinic_day_id,recorded_at`,
    [arrivalId, patientId, clinicDayId, actorId, condition, words, operationId, fingerprint])).rows[0];
  }
}
module.exports = { ArrivalRepository };
