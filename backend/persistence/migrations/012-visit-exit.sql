-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- Visit Exit: ends the encounter only (WITH_DOCTOR -> EXITED). Requires a saved consultation (the owner's rule: save clinical content before Exit).
-- Append-only exit record: who, when, which authority (DOCTOR or NURSE_EXIT_GRANT). Exit never changes the edit period or the consultation.
-- Exit is allowed only while the Visit's Clinic Day is OPEN (owner, 6:22 PM). NOT here: cancelling a Visit, blocking day-close for unended Visits (pending owner confirmation), discharge fields, follow-up, protection mode. Not applied automatically; apply only to a verified disposable database under owner authority.
BEGIN;
ALTER TABLE vip_clinical.operation_receipts DROP CONSTRAINT operation_receipts_operation_kind_check;
ALTER TABLE vip_clinical.operation_receipts DROP CONSTRAINT operation_receipts_check;
ALTER TABLE vip_clinical.operation_receipts ADD CONSTRAINT operation_receipts_operation_kind_check CHECK (operation_kind IN
  ('CASE_CREATE','CASE_COMPLETE','CASE_REOPEN','VISIT_START','ENCOUNTER_START','CONSULTATION_SAVE','CONSULTATION_REVISE','VISIT_EXIT'));
ALTER TABLE vip_clinical.operation_receipts ADD CONSTRAINT operation_receipts_check CHECK
  ((operation_kind = 'CASE_CREATE' AND event_id IS NULL AND visit_id IS NULL)
   OR (operation_kind IN ('CASE_COMPLETE','CASE_REOPEN') AND event_id IS NOT NULL AND visit_id IS NULL)
   OR (operation_kind IN ('VISIT_START','ENCOUNTER_START','CONSULTATION_SAVE','CONSULTATION_REVISE','VISIT_EXIT') AND event_id IS NULL AND visit_id IS NOT NULL));
CREATE TABLE vip_clinical.visit_exits (
  visit_id UUID PRIMARY KEY REFERENCES vip_clinical.visits(visit_id) ON DELETE RESTRICT,
  exited_by UUID NOT NULL REFERENCES public.actors(actor_id) ON DELETE RESTRICT,
  exited_at TIMESTAMPTZ NOT NULL,
  authority TEXT NOT NULL CHECK (authority IN ('DOCTOR','NURSE_EXIT_GRANT')),
  meaning_fingerprint TEXT NOT NULL CHECK (meaning_fingerprint ~ '^[0-9a-f]{64}$')
);
CREATE TRIGGER visit_exits_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON vip_clinical.visit_exits FOR EACH STATEMENT
  EXECUTE FUNCTION vip_clinical.reject_historical_mutation();
REVOKE ALL ON vip_clinical.visit_exits FROM PUBLIC;
COMMIT;
