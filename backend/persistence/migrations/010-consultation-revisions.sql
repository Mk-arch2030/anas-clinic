-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- Append-only revisions of a saved Doctor consultation. Every revision keeps who, when, a written reason, the full new content and the changed fields.
-- Standard tier (written reason + one deliberate Doctor confirmation): complaint, vitals, exam notes, diagnoses, patient instructions, follow-up.
-- Stronger tier (adds a changed-fields review and a second confirmation): investigations and treatment advice.
-- NOT here: Exit, protection mode, day-close effect, medications, Rx. Not applied automatically; apply only to a verified disposable database under owner authority.
-- Relies on PostgreSQL default constraint names for operation_receipts (unconfirmed on real PostgreSQL).
BEGIN;
ALTER TABLE vip_clinical.operation_receipts DROP CONSTRAINT operation_receipts_operation_kind_check;
ALTER TABLE vip_clinical.operation_receipts DROP CONSTRAINT operation_receipts_check;
ALTER TABLE vip_clinical.operation_receipts ADD CONSTRAINT operation_receipts_operation_kind_check CHECK (operation_kind IN
  ('CASE_CREATE','CASE_COMPLETE','CASE_REOPEN','VISIT_START','ENCOUNTER_START','CONSULTATION_SAVE','CONSULTATION_REVISE'));
ALTER TABLE vip_clinical.operation_receipts ADD CONSTRAINT operation_receipts_check CHECK
  ((operation_kind = 'CASE_CREATE' AND event_id IS NULL AND visit_id IS NULL)
   OR (operation_kind IN ('CASE_COMPLETE','CASE_REOPEN') AND event_id IS NOT NULL AND visit_id IS NULL)
   OR (operation_kind IN ('VISIT_START','ENCOUNTER_START','CONSULTATION_SAVE','CONSULTATION_REVISE') AND event_id IS NULL AND visit_id IS NOT NULL));
CREATE TABLE vip_clinical.consultation_revisions (
  revision_id UUID PRIMARY KEY,
  consultation_id UUID NOT NULL REFERENCES vip_clinical.visit_consultations(consultation_id) ON DELETE RESTRICT,
  visit_id UUID NOT NULL REFERENCES vip_clinical.visits(visit_id) ON DELETE RESTRICT,
  revision_no INTEGER NOT NULL CHECK (revision_no >= 1),
  revised_by UUID NOT NULL REFERENCES public.actors(actor_id) ON DELETE RESTRICT,
  revised_at TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) > 0),
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object' AND content <> '{}'::jsonb),
  changed_fields TEXT[] NOT NULL CHECK (cardinality(changed_fields) >= 1),
  strong_review BOOLEAN NOT NULL,
  meaning_fingerprint TEXT NOT NULL CHECK (meaning_fingerprint ~ '^[0-9a-f]{64}$'),
  UNIQUE (visit_id, revision_no)
);
CREATE TRIGGER consultation_revisions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON vip_clinical.consultation_revisions FOR EACH STATEMENT
  EXECUTE FUNCTION vip_clinical.reject_historical_mutation();
REVOKE ALL ON vip_clinical.consultation_revisions FROM PUBLIC;
COMMIT;
