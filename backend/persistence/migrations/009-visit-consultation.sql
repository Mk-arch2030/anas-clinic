-- Scope note (a description, not an approval; the approval lives in the user's chat, not in this file):
-- Doctor-only server-backed consultation save using the existing consultation screen's fields (complaint, vitals, examination,
-- preliminary and final diagnosis, investigations, treatment advice, patient instructions, follow-up).
-- Medication regimen, counseling and Rx certification are NOT here. Edit, history, Exit and protection rules are NOT decided:
-- this table is insert-only (one record per Visit, no update, no delete) until those rules are decided.
-- Not applied automatically; apply only to a verified disposable database under owner authority.
BEGIN;
ALTER TABLE vip_clinical.operation_receipts DROP CONSTRAINT operation_receipts_operation_kind_check;
ALTER TABLE vip_clinical.operation_receipts DROP CONSTRAINT operation_receipts_check;
ALTER TABLE vip_clinical.operation_receipts ADD CONSTRAINT operation_receipts_operation_kind_check CHECK (operation_kind IN
  ('CASE_CREATE','CASE_COMPLETE','CASE_REOPEN','VISIT_START','ENCOUNTER_START','CONSULTATION_SAVE'));
ALTER TABLE vip_clinical.operation_receipts ADD CONSTRAINT operation_receipts_check CHECK
  ((operation_kind = 'CASE_CREATE' AND event_id IS NULL AND visit_id IS NULL)
   OR (operation_kind IN ('CASE_COMPLETE','CASE_REOPEN') AND event_id IS NOT NULL AND visit_id IS NULL)
   OR (operation_kind IN ('VISIT_START','ENCOUNTER_START','CONSULTATION_SAVE') AND event_id IS NULL AND visit_id IS NOT NULL));
CREATE TABLE vip_clinical.visit_consultations (
  consultation_id UUID PRIMARY KEY,
  visit_id UUID NOT NULL UNIQUE REFERENCES vip_clinical.visits(visit_id) ON DELETE RESTRICT,
  saved_by UUID NOT NULL REFERENCES public.actors(actor_id) ON DELETE RESTRICT,
  saved_at TIMESTAMPTZ NOT NULL,
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object' AND content <> '{}'::jsonb),
  meaning_fingerprint TEXT NOT NULL CHECK (meaning_fingerprint ~ '^[0-9a-f]{64}$')
);
CREATE TRIGGER visit_consultations_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON vip_clinical.visit_consultations FOR EACH STATEMENT
  EXECUTE FUNCTION vip_clinical.reject_historical_mutation();
REVOKE ALL ON vip_clinical.visit_consultations FROM PUBLIC;
COMMIT;
