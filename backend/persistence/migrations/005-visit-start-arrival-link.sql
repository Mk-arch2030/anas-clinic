-- Links a started Visit to the single arrival it was started from. Additive, forward-only, not applied automatically.
-- Does not touch 001-004 or the visits table. One arrival can start at most one Visit.
-- The Visit's type_confirmed_by records the acting Doctor or explicitly delegated Nurse who started it
-- (executor attribution only, not a separate medical approval).
BEGIN;
CREATE TABLE vip_clinical.visit_arrivals (
  visit_id UUID PRIMARY KEY REFERENCES vip_clinical.visits(visit_id) ON DELETE RESTRICT,
  arrival_id UUID NOT NULL UNIQUE REFERENCES vip_clinical.arrivals(arrival_id) ON DELETE RESTRICT
);
CREATE TRIGGER visit_arrivals_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON vip_clinical.visit_arrivals FOR EACH STATEMENT
  EXECUTE FUNCTION vip_clinical.reject_historical_mutation();
REVOKE ALL ON vip_clinical.visit_arrivals FROM PUBLIC;
COMMIT;
