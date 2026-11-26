-- Arrival fact, recorded separately from Visit start (Hamo, Nov 25 2026).
-- Additive and forward-only: does not touch 001, 002 or 003. Not applied automatically.
-- Apply only to a verified disposable database under owner authority.
-- Holds operational intake only: the arrival grade and the patient's own words.
-- It records no diagnosis, treatment, vital signs or clinical decision.
-- A later Visit-start migration decides how a Visit references an arrival; nothing here consumes one.
BEGIN;
CREATE TABLE vip_clinical.arrivals (
  arrival_id UUID PRIMARY KEY,
  patient_id UUID NOT NULL REFERENCES public.patients(patient_id) ON DELETE RESTRICT,
  clinic_day_id TEXT NOT NULL REFERENCES public.clinic_days(clinic_day_id) ON DELETE RESTRICT,
  recorded_by UUID NOT NULL REFERENCES public.actors(actor_id) ON DELETE RESTRICT,
  recorded_at TIMESTAMPTZ NOT NULL,
  arrival_condition TEXT NOT NULL CHECK (arrival_condition IN
    ('Normal','Moderately Unwell','Severely Unwell')),
  patient_words TEXT NOT NULL CHECK (length(btrim(patient_words)) > 0 AND length(patient_words) <= 4000),
  operation_id UUID NOT NULL,
  meaning_fingerprint TEXT NOT NULL CHECK (meaning_fingerprint ~ '^[0-9a-f]{64}$'),
  UNIQUE(recorded_by, operation_id)
);
CREATE INDEX arrivals_day_patient ON vip_clinical.arrivals(clinic_day_id, patient_id, recorded_at);
CREATE TRIGGER arrivals_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON vip_clinical.arrivals FOR EACH STATEMENT
  EXECUTE FUNCTION vip_clinical.reject_historical_mutation();
REVOKE ALL ON vip_clinical.arrivals FROM PUBLIC;
COMMIT;
