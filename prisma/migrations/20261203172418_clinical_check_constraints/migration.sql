-- Clinical value guards carried over from the Supabase schema.
-- The API validates the same ranges; these keep the data sound whatever writes it.

ALTER TABLE "identification_checks"
  ADD CONSTRAINT "identification_checks_check_number_range" CHECK ("check_number" BETWEEN 1 AND 8),
  ADD CONSTRAINT "identification_checks_blood_loss_this_check_nonneg" CHECK ("blood_loss_this_check" >= 0),
  ADD CONSTRAINT "identification_checks_cumulative_blood_loss_nonneg" CHECK ("cumulative_blood_loss" >= 0),
  ADD CONSTRAINT "identification_checks_heart_rate_range" CHECK ("heart_rate" IS NULL OR "heart_rate" BETWEEN 30 AND 300),
  ADD CONSTRAINT "identification_checks_systolic_bp_range" CHECK ("systolic_bp" IS NULL OR "systolic_bp" BETWEEN 50 AND 300),
  ADD CONSTRAINT "identification_checks_diastolic_bp_range" CHECK ("diastolic_bp" IS NULL OR "diastolic_bp" BETWEEN 30 AND 200),
  ADD CONSTRAINT "identification_checks_temperature_range" CHECK ("temperature" IS NULL OR "temperature" BETWEEN 30 AND 45),
  ADD CONSTRAINT "identification_checks_respiratory_rate_range" CHECK ("respiratory_rate" IS NULL OR "respiratory_rate" BETWEEN 0 AND 60),
  ADD CONSTRAINT "identification_checks_spo2_range" CHECK ("spo2" IS NULL OR "spo2" BETWEEN 0 AND 100);

ALTER TABLE "pph_cases"
  ADD CONSTRAINT "pph_cases_blood_loss_nonneg" CHECK ("blood_loss_ml" >= 0),
  ADD CONSTRAINT "pph_cases_check_count_nonneg" CHECK ("check_count" >= 0);

ALTER TABLE "maternal_profiles"
  ADD CONSTRAINT "maternal_profiles_age_range" CHECK ("age" IS NULL OR ("age" > 0 AND "age" < 120)),
  ADD CONSTRAINT "maternal_profiles_parity_nonneg" CHECK ("parity" IS NULL OR "parity" >= 0);

ALTER TABLE "vital_signs"
  ADD CONSTRAINT "vital_signs_blood_loss_nonneg" CHECK ("blood_loss_ml" IS NULL OR "blood_loss_ml" >= 0);
