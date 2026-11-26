-- Scope note (a description of the implemented behaviour; this file is not an approval):
-- An authorized prescription must hold at least one medication, and every medication must have a non-blank name, dose, frequency and duration. Drafts are unchanged (only a medication name is needed to save a draft).
-- The same rule is checked by the authorize route; this constraint is the database-level guard. The decision itself is recorded in the Owner's WhatsApp conversation (Nov 26, 12:16 AM), not in this file.
-- Not applied automatically; apply only through the reviewed bootstrap path.
BEGIN;
CREATE FUNCTION vip_clinical.rx_content_complete(c jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(c->'items') = 'array' AND jsonb_array_length(c->'items') > 0 THEN
    NOT EXISTS (SELECT 1 FROM jsonb_array_elements(c->'items') i WHERE NOT coalesce(
      jsonb_typeof(i->'medication') = 'string' AND btrim(i->>'medication') <> ''
      AND jsonb_typeof(i->'dose') = 'string' AND btrim(i->>'dose') <> ''
      AND jsonb_typeof(i->'frequency') = 'string' AND btrim(i->>'frequency') <> ''
      AND jsonb_typeof(i->'duration') = 'string' AND btrim(i->>'duration') <> '', false))
  ELSE false END
$$;
ALTER TABLE vip_clinical.prescription_authorizations ADD CONSTRAINT prescription_authorizations_content_complete CHECK (vip_clinical.rx_content_complete(content));
COMMIT;
