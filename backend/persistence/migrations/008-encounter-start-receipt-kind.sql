-- Source: contract-grounded operational transition (CASE-LIFECYCLE-POLICY-B-CONTROLLED-AMENDMENT-V2.md: explicit Doctor encounter start
-- moves a Visit from AWAITING_DOCTOR to WITH_DOCTOR), routed by the main agent. No clinical content, no grant. Not an approval.
-- Forward-only: lets the durable operation receipt record ENCOUNTER_START. Existing receipts are untouched.
-- Not applied automatically. Constraint names are the PostgreSQL defaults created by 002.
BEGIN;
ALTER TABLE vip_clinical.operation_receipts DROP CONSTRAINT operation_receipts_operation_kind_check;
ALTER TABLE vip_clinical.operation_receipts DROP CONSTRAINT operation_receipts_check;
ALTER TABLE vip_clinical.operation_receipts ADD CONSTRAINT operation_receipts_operation_kind_check CHECK (operation_kind IN
  ('CASE_CREATE','CASE_COMPLETE','CASE_REOPEN','VISIT_START','ENCOUNTER_START'));
ALTER TABLE vip_clinical.operation_receipts ADD CONSTRAINT operation_receipts_check CHECK
  ((operation_kind = 'CASE_CREATE' AND event_id IS NULL AND visit_id IS NULL)
   OR (operation_kind IN ('CASE_COMPLETE','CASE_REOPEN') AND event_id IS NOT NULL AND visit_id IS NULL)
   OR (operation_kind IN ('VISIT_START','ENCOUNTER_START') AND event_id IS NULL AND visit_id IS NOT NULL));
COMMIT;
