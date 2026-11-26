-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- Correction of an AUTHORIZED prescription creates a NEW version (version n+1) that starts unauthorized and needs its own Doctor Authorization; the authorized original is retained unchanged and keeps its own
-- issuance snapshot. Source reference only (a comment is not an approval): the user's WhatsApp reply wamid ...QUM5RkRBODAzRDUx... at 10:26:18 PM Nov 25 in phone_messages answers the question on keeping authorized versions unchanged.
-- Still NOT decided and NOT here: cancel/replace of a prescription, mandatory item fields beyond a medication name, printed identity/credentials, whether the previous authorization stays usable while a newer version is pending.
-- Not applied automatically; apply only through the reviewed bootstrap path.
BEGIN;
ALTER TABLE vip_clinical.prescriptions DROP CONSTRAINT prescriptions_version_check;
ALTER TABLE vip_clinical.prescriptions ADD CONSTRAINT prescriptions_version_check CHECK (version >= 1 AND version <= 1000);
ALTER TABLE vip_clinical.prescriptions ADD COLUMN based_on_version INTEGER CHECK (based_on_version IS NULL OR based_on_version = version - 1);
ALTER TABLE vip_clinical.prescriptions ADD CONSTRAINT prescriptions_based_on_chk CHECK ((version = 1 AND based_on_version IS NULL) OR (version > 1 AND based_on_version IS NOT NULL));
ALTER TABLE vip_clinical.prescription_operations DROP CONSTRAINT prescription_operations_operation_kind_check;
ALTER TABLE vip_clinical.prescription_operations ADD CONSTRAINT prescription_operations_operation_kind_check CHECK (operation_kind IN ('PRESCRIPTION_SAVE_DRAFT','PRESCRIPTION_AUTHORIZE','PRESCRIPTION_NEW_VERSION'));
CREATE FUNCTION vip_clinical.require_previous_version_authorized() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.version > 1 AND NOT EXISTS (
    SELECT 1 FROM vip_clinical.prescriptions p JOIN vip_clinical.prescription_authorizations a ON a.prescription_id = p.prescription_id
    WHERE p.visit_id = NEW.visit_id AND p.version = NEW.version - 1) THEN
    RAISE EXCEPTION 'A new prescription version needs the previous version authorized' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER prescriptions_previous_authorized BEFORE INSERT ON vip_clinical.prescriptions
  FOR EACH ROW EXECUTE FUNCTION vip_clinical.require_previous_version_authorized();
COMMIT;
