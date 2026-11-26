-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- 1) A separate, Doctor-granted, revocable Nurse capability PATIENT_PERSONAL_EDIT (owner, WhatsApp Nov 25 9:03 to 9:04 PM: Nurse edit only by explicit independent delegation, never automatic).
-- 2) Each personal-data correction records the OPEN Clinic Day it was made in (owner, 9:33 to 9:34 PM: the edit is tied to the day and stays in the system after the day closes). Doctor edits with no open day keep NULL.
-- Existing rows keep NULL. The history stays append-only (the existing trigger still rejects UPDATE/DELETE/TRUNCATE; adding a column is not an update of a row).
-- Apply only to a verified disposable acceptance database under owner authority. Not applied automatically.
BEGIN;
ALTER TABLE vip_auth.delegations DROP CONSTRAINT delegations_capabilities_check;
ALTER TABLE vip_auth.delegations ADD CONSTRAINT delegations_capabilities_check CHECK
  (capabilities <@ ARRAY['ARRIVAL','PATIENT_DATA_RECORDING','EXIT','DOCTOR_NOTIFICATION','VISIT_START','OPERATIONAL_VIEW','PATIENT_PERSONAL_EDIT']::TEXT[]);
ALTER TABLE vip_clinical.patient_personal_edits ADD COLUMN clinic_day_id TEXT REFERENCES public.clinic_days(clinic_day_id) ON DELETE RESTRICT;
CREATE INDEX patient_personal_edits_day_idx ON vip_clinical.patient_personal_edits (clinic_day_id);
COMMIT;
