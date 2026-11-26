-- Owner-approved (Hamo, 2026-11-25 4:08 PM): a separate, Doctor-granted, revocable operational-view permission for the Nurse.
-- Source: Hamo's own WhatsApp reply at 4:08 PM on 2026-11-25 approving a separate Doctor-granted, revocable operational-view permission, relayed by the main agent. This comment is a pointer, not an approval.
-- Apply only to a verified disposable acceptance database under owner authority. Not applied automatically.
BEGIN;
ALTER TABLE vip_auth.delegations DROP CONSTRAINT delegations_capabilities_check;
ALTER TABLE vip_auth.delegations ADD CONSTRAINT delegations_capabilities_check CHECK
  (capabilities <@ ARRAY['ARRIVAL','PATIENT_DATA_RECORDING','EXIT','DOCTOR_NOTIFICATION','VISIT_START','OPERATIONAL_VIEW']::TEXT[]);
COMMIT;
