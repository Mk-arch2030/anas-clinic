-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- Adds the operation kind PRESCRIPTION_CONTINUE_EXCEPTION: a pending unauthorized correction draft (version 2 or later) whose normal edit period ended is continued through the exceptional path. The Doctor's reason and necessity are stored on that draft (columns from migration 019); the authorized original is not touched.
-- Not applied automatically; apply only through the reviewed bootstrap path.
BEGIN;
ALTER TABLE vip_clinical.prescription_operations DROP CONSTRAINT prescription_operations_operation_kind_check;
ALTER TABLE vip_clinical.prescription_operations ADD CONSTRAINT prescription_operations_operation_kind_check CHECK (operation_kind IN ('PRESCRIPTION_SAVE_DRAFT','PRESCRIPTION_AUTHORIZE','PRESCRIPTION_NEW_VERSION','PRESCRIPTION_NEW_VERSION_EXCEPTION','PRESCRIPTION_CONTINUE_EXCEPTION'));
COMMIT;
