-- Owner rule (Hamo, 2026-11-25 4:00 PM): the same Case on the same Clinic Day continues the existing Visit; no second Visit.
-- Source: Hamo's own WhatsApp reply at 4:00 PM on 2026-11-25 (same Clinic Day: continue the existing Visit, no new one), relayed by the main agent. This comment is a pointer, not an approval.
-- Fails loudly if existing data already holds two Visits for one (case, day); it never deletes or edits history.
BEGIN;
CREATE UNIQUE INDEX visits_one_per_case_clinic_day ON vip_clinical.visits(case_id, clinic_day_id);
COMMIT;
