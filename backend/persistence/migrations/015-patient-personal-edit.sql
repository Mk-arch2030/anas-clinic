-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- Correction of a registered Patient's PERSONAL data only, as agreed with the owner on WhatsApp (Nov 25, 9:02 to 9:05 PM): the five fields name, profession, phone, gender and date of birth;
-- CPN, the technical id and the registration date never change; Past History, allergies and consultations are outside this edit. Every edit needs a written reason and keeps old value, new value,
-- actor and time in an append-only record (no deletion of history). Age stays derived from the date of birth.
-- NOT decided and NOT here: who may read this history, and the Nurse edit path (explicit delegation was agreed, the rule for a patient WITH_DOCTOR is still open). No Nurse capability exists.
-- Documents issued later keep a snapshot (agreed for future issuance); nothing in this migration issues or snapshots a document.
-- Not applied automatically; apply only through the reviewed bootstrap path.
BEGIN;
CREATE TABLE vip_clinical.patient_personal_edits (
  edit_id UUID PRIMARY KEY DEFAULT uuidv7(),
  operation_id UUID NOT NULL,
  patient_id UUID NOT NULL REFERENCES public.patients(patient_id) ON DELETE RESTRICT,
  field_name TEXT NOT NULL CHECK (field_name IN ('name','profession','phone','gender','date_of_birth')),
  old_value TEXT NOT NULL,
  new_value TEXT NOT NULL CHECK (old_value <> new_value),
  reason TEXT NOT NULL CHECK (length(btrim(reason)) > 0 AND length(reason) <= 1000),
  edited_by UUID NOT NULL REFERENCES public.actors(actor_id) ON DELETE RESTRICT,
  edited_at TIMESTAMPTZ NOT NULL,
  meaning_fingerprint TEXT NOT NULL CHECK (meaning_fingerprint ~ '^[0-9a-f]{64}$'),
  UNIQUE (edited_by, operation_id, field_name)
);
CREATE INDEX patient_personal_edits_patient_idx ON vip_clinical.patient_personal_edits (patient_id, edited_at);
CREATE TRIGGER patient_personal_edits_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON vip_clinical.patient_personal_edits FOR EACH STATEMENT
  EXECUTE FUNCTION vip_clinical.reject_historical_mutation();
REVOKE ALL ON vip_clinical.patient_personal_edits FROM PUBLIC;
COMMIT;
