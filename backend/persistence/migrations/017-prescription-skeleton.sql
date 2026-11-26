-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- SKELETON of the Visit-scoped Prescription from the factory decision (ARCHITECTURE/VIP-CERTIFIED-PRESCRIPTION-OUTPUT-FACTORY-DECISION-V1.md, repo statements): Visit -> Prescription -> items,
-- counseling, patient instructions -> Doctor Authorization. One DRAFT per Visit, edited only by the Doctor; a Doctor Authorization freezes it. The authorization record also keeps the issuance snapshot of
-- the five personal fields plus CPN (agreed on WhatsApp Nov 25, 9:04 PM for future issuance) so a later patient edit never changes an issued prescription.
-- NOT decided and NOT here: what happens to a correction after authorization (new version, cancel, replace), mandatory item fields beyond a medication name, the printed identity/credentials of the Doctor,
-- authorization after Exit. The version column is fixed at 1 and unique per Visit until that is decided; any change after authorization is refused.
-- Not applied automatically; apply only through the reviewed bootstrap path.
BEGIN;
CREATE TABLE vip_clinical.prescriptions (
  prescription_id UUID PRIMARY KEY DEFAULT uuidv7(),
  visit_id UUID NOT NULL REFERENCES vip_clinical.visits(visit_id) ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version = 1),
  content JSONB NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_by UUID NOT NULL REFERENCES public.actors(actor_id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_by UUID NOT NULL REFERENCES public.actors(actor_id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (visit_id, version)
);
CREATE TABLE vip_clinical.prescription_authorizations (
  prescription_id UUID PRIMARY KEY REFERENCES vip_clinical.prescriptions(prescription_id) ON DELETE RESTRICT,
  authorized_by UUID NOT NULL REFERENCES public.actors(actor_id) ON DELETE RESTRICT,
  authorized_at TIMESTAMPTZ NOT NULL,
  authorized_revision INTEGER NOT NULL,
  content JSONB NOT NULL,
  content_fingerprint TEXT NOT NULL CHECK (content_fingerprint ~ '^[0-9a-f]{64}$'),
  patient_snapshot JSONB NOT NULL,
  age_years_at_issuance INTEGER
);
CREATE TABLE vip_clinical.prescription_operations (
  actor_id UUID NOT NULL REFERENCES public.actors(actor_id) ON DELETE RESTRICT,
  operation_id UUID NOT NULL,
  operation_kind TEXT NOT NULL CHECK (operation_kind IN ('PRESCRIPTION_SAVE_DRAFT','PRESCRIPTION_AUTHORIZE')),
  meaning_fingerprint TEXT NOT NULL CHECK (meaning_fingerprint ~ '^[0-9a-f]{64}$'),
  committed_result JSONB NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (actor_id, operation_id)
);
CREATE FUNCTION vip_clinical.reject_authorized_prescription_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM vip_clinical.prescription_authorizations WHERE prescription_id = OLD.prescription_id) THEN
    RAISE EXCEPTION 'Authorized prescription is retained unchanged' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Prescriptions are not deleted' USING ERRCODE = '55000'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER prescriptions_frozen_after_authorization BEFORE UPDATE OR DELETE ON vip_clinical.prescriptions
  FOR EACH ROW EXECUTE FUNCTION vip_clinical.reject_authorized_prescription_change();
CREATE TRIGGER prescription_authorizations_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON vip_clinical.prescription_authorizations FOR EACH STATEMENT EXECUTE FUNCTION vip_clinical.reject_historical_mutation();
CREATE TRIGGER prescription_operations_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON vip_clinical.prescription_operations FOR EACH STATEMENT EXECUTE FUNCTION vip_clinical.reject_historical_mutation();
REVOKE ALL ON vip_clinical.prescriptions, vip_clinical.prescription_authorizations, vip_clinical.prescription_operations FROM PUBLIC;
COMMIT;
