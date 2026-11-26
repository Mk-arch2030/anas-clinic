-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- A correction (version n+1, n >= 1) after the normal edit period (CLOSED day, 72 hours or more after closed_at) is an exceptional correction: it stores the Doctor's written reason and necessity on the new version.
-- Both columns are set together or not at all; version 1 never carries them. Authorized rows stay append-only (migration 017). Not applied automatically; apply only through the reviewed bootstrap path.
BEGIN;
ALTER TABLE vip_clinical.prescriptions ADD COLUMN exception_reason TEXT CHECK (exception_reason IS NULL OR length(btrim(exception_reason)) > 0);
ALTER TABLE vip_clinical.prescriptions ADD COLUMN exception_necessity TEXT CHECK (exception_necessity IS NULL OR length(btrim(exception_necessity)) > 0);
ALTER TABLE vip_clinical.prescriptions ADD CONSTRAINT prescriptions_exception_chk CHECK ((exception_reason IS NULL) = (exception_necessity IS NULL) AND (version > 1 OR exception_reason IS NULL));
ALTER TABLE vip_clinical.prescription_operations DROP CONSTRAINT prescription_operations_operation_kind_check;
ALTER TABLE vip_clinical.prescription_operations ADD CONSTRAINT prescription_operations_operation_kind_check CHECK (operation_kind IN ('PRESCRIPTION_SAVE_DRAFT','PRESCRIPTION_AUTHORIZE','PRESCRIPTION_NEW_VERSION','PRESCRIPTION_NEW_VERSION_EXCEPTION'));
COMMIT;
