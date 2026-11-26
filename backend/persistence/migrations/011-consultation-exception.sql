-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- Adds the written necessity of an exceptional Doctor correction made after the 72-hour edit period. NULL = a normal in-period revision.
-- Revisions stay append-only (the immutability trigger from 010 is unchanged). Not applied automatically; apply only to a verified disposable database under owner authority.
BEGIN;
ALTER TABLE vip_clinical.consultation_revisions ADD COLUMN exception_necessity TEXT CHECK (exception_necessity IS NULL OR length(btrim(exception_necessity)) > 0);
COMMIT;
