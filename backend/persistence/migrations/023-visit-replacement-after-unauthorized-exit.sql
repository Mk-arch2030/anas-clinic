-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- Owner decision, Dec 5 2026 (relayed by the main agent at 6:01 PM): a Visit that ends by EXIT without an
-- authorized prescription must not leave the patient with a dead end, so a replacement Visit for the same
-- Case on the same Clinic Day is allowed in exactly that shape. The invariant he set is unchanged: there is
-- never more than one live Visit per (Case, Clinic Day).
-- How: a Visit occupies its day slot through `blocks_replacement`, TRUE from creation. Exit sets it to the
-- answer to "does this Visit carry an authorized prescription?" — so a Visit that exited WITH an authorized
-- prescription keeps the slot, and one that exited with only a draft (or nothing) releases it. Authorization
-- of a first-version draft is impossible after exit (prescription-routes initialGate), so the flag decided at
-- exit is final: nothing can turn a released slot back into a held one.
-- The unique index keeps the concurrency guarantee: at most one row per (Case, Clinic Day) whose
-- encounter_status is not CANCELLED and whose blocks_replacement is TRUE. A replacement Visit is inserted as
-- AWAITING_DOCTOR with blocks_replacement TRUE, so two simultaneous replacements cannot both land.
-- Backfill: existing EXITED Visits are set by the same rule, so a day that already dead-ended is freed.
-- Not applied automatically; apply only through the reviewed bootstrap path. Migration 014 is superseded on
-- the index only; cancelled Visits keep releasing the slot exactly as before.
BEGIN;

ALTER TABLE vip_clinical.visits ADD COLUMN blocks_replacement boolean NOT NULL DEFAULT TRUE;

UPDATE vip_clinical.visits v SET blocks_replacement = EXISTS (
  SELECT 1 FROM vip_clinical.prescriptions p
  JOIN vip_clinical.prescription_authorizations a ON a.prescription_id = p.prescription_id
  WHERE p.visit_id = v.visit_id)
WHERE v.encounter_status = 'EXITED';

DROP INDEX vip_clinical.visits_one_active_per_case_clinic_day;

CREATE UNIQUE INDEX visits_one_active_per_case_clinic_day ON vip_clinical.visits(case_id, clinic_day_id)
  WHERE encounter_status <> 'CANCELLED' AND blocks_replacement;

COMMIT;
