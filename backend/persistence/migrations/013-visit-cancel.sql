-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- Visit cancellation, as approved by the owner on WhatsApp (Nov 25, 6:44-6:46 PM): Doctor only, a written reason is required, the cancelled Visit and its actor/time/reason are kept (no deletion),
-- and only a Visit with NO saved consultation can be cancelled (a saved consultation is corrected through the approved revision flow). A cancelled Visit counts as ended for day-close.
-- Replacement Visit on the same Case and day: decided later, see 014. NOT decided and NOT here: who besides the Doctor sees the cancelled Visit.
-- Not applied automatically; apply only through the reviewed bootstrap path.
BEGIN;
ALTER TABLE vip_clinical.visits DROP CONSTRAINT visits_encounter_status_check;
ALTER TABLE vip_clinical.visits ADD CONSTRAINT visits_encounter_status_check CHECK (encounter_status IN ('AWAITING_DOCTOR','WITH_DOCTOR','EXITED','CANCELLED'));
ALTER TABLE vip_clinical.operation_receipts DROP CONSTRAINT operation_receipts_operation_kind_check;
ALTER TABLE vip_clinical.operation_receipts DROP CONSTRAINT operation_receipts_check;
ALTER TABLE vip_clinical.operation_receipts ADD CONSTRAINT operation_receipts_operation_kind_check CHECK (operation_kind IN
  ('CASE_CREATE','CASE_COMPLETE','CASE_REOPEN','VISIT_START','ENCOUNTER_START','CONSULTATION_SAVE','CONSULTATION_REVISE','VISIT_EXIT','VISIT_CANCEL'));
ALTER TABLE vip_clinical.operation_receipts ADD CONSTRAINT operation_receipts_check CHECK
  ((operation_kind = 'CASE_CREATE' AND event_id IS NULL AND visit_id IS NULL)
   OR (operation_kind IN ('CASE_COMPLETE','CASE_REOPEN') AND event_id IS NOT NULL AND visit_id IS NULL)
   OR (operation_kind IN ('VISIT_START','ENCOUNTER_START','CONSULTATION_SAVE','CONSULTATION_REVISE','VISIT_EXIT','VISIT_CANCEL') AND event_id IS NULL AND visit_id IS NOT NULL));
CREATE TABLE vip_clinical.visit_cancellations (
  visit_id UUID PRIMARY KEY REFERENCES vip_clinical.visits(visit_id) ON DELETE RESTRICT,
  cancelled_by UUID NOT NULL REFERENCES public.actors(actor_id) ON DELETE RESTRICT,
  cancelled_at TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) > 0 AND length(reason) <= 1000),
  status_before TEXT NOT NULL CHECK (status_before IN ('AWAITING_DOCTOR','WITH_DOCTOR')),
  meaning_fingerprint TEXT NOT NULL CHECK (meaning_fingerprint ~ '^[0-9a-f]{64}$')
);
CREATE TRIGGER visit_cancellations_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON vip_clinical.visit_cancellations FOR EACH STATEMENT
  EXECUTE FUNCTION vip_clinical.reject_historical_mutation();
REVOKE ALL ON vip_clinical.visit_cancellations FROM PUBLIC;
COMMIT;
