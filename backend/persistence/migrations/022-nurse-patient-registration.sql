-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- 1) An eighth, Doctor-granted, revocable Nurse capability PATIENT_REGISTER: the Nurse registers a NEW patient from the counter with basic data only.
--    (Owner, WhatsApp 2026-12-05: a new patient is registered with basic data only and the past history is completed by the Doctor; and the arrival
--    is recorded as a separate step, not inside the registration.)
-- 2) The capability widens the allowed set only. It is granted to nobody by this migration: every delegation keeps exactly the capabilities it had,
--    so the new switch starts OFF for every Nurse and the Doctor turns it on himself, piece by piece.
-- The full intake route (basic data plus past history) stays Doctor-only and carries its own operation name, so this capability cannot reach it.
-- Apply only to a verified database under owner authority, after a fresh backup. Not applied automatically.
BEGIN;
ALTER TABLE vip_auth.delegations DROP CONSTRAINT delegations_capabilities_check;
ALTER TABLE vip_auth.delegations ADD CONSTRAINT delegations_capabilities_check CHECK
  (capabilities <@ ARRAY['ARRIVAL','PATIENT_DATA_RECORDING','EXIT','DOCTOR_NOTIFICATION','VISIT_START','OPERATIONAL_VIEW','PATIENT_PERSONAL_EDIT','PATIENT_REGISTER']::TEXT[]);
COMMIT;
