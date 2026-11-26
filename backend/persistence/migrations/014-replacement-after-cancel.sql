-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- Pointer, not an approval: the owner's WhatsApp reply on Nov 25, 7:17 PM (in the WhatsApp history) answered the question whether a cancelled no-consultation Visit permits a replacement Visit for the same Case and Clinic Day, with the cancelled record kept: he agreed.
-- Effect: a CANCELLED Visit no longer occupies the one-Visit-per-Case-per-Day slot. At most ONE non-cancelled Visit per (Case, Clinic Day) still holds. The cancelled Visit is never reopened, edited or deleted; the replacement is a new Visit that needs its own unused arrival.
-- Not applied automatically; apply only through the reviewed bootstrap path. Migration 006 is unchanged (history is preserved).
-- Repeat cycles: the owner's WhatsApp reply on Nov 25, 7:29 PM (pointer, not an approval) allows a second and later replacement on the same Case and day under the same conditions (Doctor only, no saved consultation, written reason recorded each time). No limit is imposed.
BEGIN;
DROP INDEX vip_clinical.visits_one_per_case_clinic_day;
CREATE UNIQUE INDEX visits_one_active_per_case_clinic_day ON vip_clinical.visits(case_id, clinic_day_id) WHERE encounter_status <> 'CANCELLED';
COMMIT;
