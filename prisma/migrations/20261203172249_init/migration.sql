-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('midwife', 'supervisor', 'admin');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT,
    "full_name" TEXT NOT NULL,
    "phone" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'midwife',
    "professional_role" TEXT,
    "years_of_experience" INTEGER,
    "facility_location" TEXT,
    "current_training_stage" TEXT NOT NULL DEFAULT 'Beginner',
    "training_completion_percentage" INTEGER NOT NULL DEFAULT 0,
    "avatar_url" TEXT,
    "bio" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "voice_enabled" BOOLEAN NOT NULL DEFAULT true,
    "voice_language" TEXT NOT NULL DEFAULT 'en-US',
    "voice_speed" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "last_active_at" TIMESTAMPTZ(3) NOT NULL,
    "mfa" JSONB,
    "metadata" JSONB,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_refresh_tokens" (
    "id" TEXT NOT NULL,
    "family_id" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "family_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "claims" JSONB,

    CONSTRAINT "auth_refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_revoked_families" (
    "family_id" TEXT NOT NULL,
    "revoked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_revoked_families_pkey" PRIMARY KEY ("family_id")
);

-- CreateTable
CREATE TABLE "auth_email_tokens" (
    "id" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "fingerprint" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "auth_email_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maternal_profiles" (
    "id" UUID NOT NULL,
    "patient_id" TEXT,
    "patient_name" TEXT,
    "age" INTEGER,
    "parity" INTEGER,
    "gestational_age" INTEGER,
    "has_anemia" BOOLEAN NOT NULL DEFAULT false,
    "has_pph_history" BOOLEAN NOT NULL DEFAULT false,
    "has_multiple_pregnancy" BOOLEAN NOT NULL DEFAULT false,
    "has_placenta_previa" BOOLEAN NOT NULL DEFAULT false,
    "has_hypertension" BOOLEAN NOT NULL DEFAULT false,
    "has_prolonged_labor" BOOLEAN NOT NULL DEFAULT false,
    "other_risk_factors" JSONB NOT NULL DEFAULT '[]',
    "risk_level" TEXT,
    "risk_score" INTEGER,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    "server_updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maternal_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pph_cases" (
    "id" UUID NOT NULL,
    "maternal_profile_id" UUID,
    "midwife_id" UUID NOT NULL,
    "case_number" TEXT,
    "delivery_time" TIMESTAMPTZ(3),
    "pph_detected_time" TIMESTAMPTZ(3),
    "status" TEXT NOT NULL DEFAULT 'prevention',
    "phase" TEXT NOT NULL DEFAULT 'emotive',
    "blood_loss_ml" INTEGER NOT NULL DEFAULT 0,
    "shock_index" DOUBLE PRECISION,
    "outcome" TEXT,
    "emotive_completed" BOOLEAN NOT NULL DEFAULT false,
    "pph_detected" BOOLEAN NOT NULL DEFAULT false,
    "cause_tone" BOOLEAN NOT NULL DEFAULT false,
    "cause_trauma" BOOLEAN NOT NULL DEFAULT false,
    "cause_tissue" BOOLEAN NOT NULL DEFAULT false,
    "cause_thrombin" BOOLEAN NOT NULL DEFAULT false,
    "escalated" BOOLEAN NOT NULL DEFAULT false,
    "escalation_time" TIMESTAMPTZ(3),
    "escalation_notes" TEXT,
    "notes" TEXT,
    "documentation_notes" TEXT,
    "follow_up_recommendations" TEXT,
    "lessons_learned" TEXT,
    "referral_facility" TEXT,
    "referral_contact" TEXT,
    "documented_by" TEXT,
    "documented_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "monitoring_started_at" TIMESTAMPTZ(3),
    "monitoring_ended_at" TIMESTAMPTZ(3),
    "last_check_time" TIMESTAMPTZ(3),
    "check_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    "server_updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pph_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interventions" (
    "id" UUID NOT NULL,
    "pph_case_id" UUID NOT NULL,
    "type" TEXT,
    "name" TEXT,
    "category" TEXT,
    "performed_at" TIMESTAMPTZ(3),
    "performed_by" UUID NOT NULL,
    "dosage" TEXT,
    "route" TEXT,
    "response" TEXT,
    "notes" TEXT,
    "is_completed" BOOLEAN NOT NULL DEFAULT true,
    "order_sequence" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    "server_updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interventions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vital_signs" (
    "id" UUID NOT NULL,
    "pph_case_id" UUID NOT NULL,
    "heart_rate" INTEGER,
    "systolic_bp" INTEGER,
    "diastolic_bp" INTEGER,
    "shock_index" DOUBLE PRECISION,
    "temperature" DOUBLE PRECISION,
    "respiratory_rate" INTEGER,
    "spo2" INTEGER,
    "blood_loss_ml" INTEGER,
    "blood_loss_method" TEXT,
    "blood_loss_image_uri" TEXT,
    "recorded_at" TIMESTAMPTZ(3),
    "recorded_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    "server_updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vital_signs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "identification_checks" (
    "id" UUID NOT NULL,
    "pph_case_id" UUID NOT NULL,
    "check_number" INTEGER NOT NULL,
    "check_time" TIMESTAMPTZ(3) NOT NULL,
    "blood_loss_this_check" INTEGER NOT NULL,
    "cumulative_blood_loss" INTEGER NOT NULL,
    "pph_detected" BOOLEAN NOT NULL DEFAULT false,
    "heart_rate" INTEGER,
    "systolic_bp" INTEGER,
    "diastolic_bp" INTEGER,
    "shock_index" DOUBLE PRECISION,
    "temperature" DOUBLE PRECISION,
    "respiratory_rate" INTEGER,
    "spo2" INTEGER,
    "notes" TEXT,
    "recorded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    "server_updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "identification_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_content" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "content_type" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "module_type" TEXT NOT NULL,
    "content_data" JSONB NOT NULL,
    "required_stage" TEXT,
    "sequence_order" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "training_content_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_progress" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Not Started',
    "time_spent_seconds" INTEGER NOT NULL DEFAULT 0,
    "last_accessed_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    "server_updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_assessments" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "is_passed" BOOLEAN NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "time_taken_seconds" INTEGER,
    "assessment_data" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    "server_updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certificates" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "certificate_type" TEXT NOT NULL,
    "issue_date" TIMESTAMPTZ(3) NOT NULL,
    "score" DOUBLE PRECISION,
    "certificate_url" TEXT,
    "identifier" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    "server_updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "action" TEXT NOT NULL,
    "table_name" TEXT,
    "record_id" TEXT,
    "details" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions"("user_id");

-- CreateIndex
CREATE INDEX "auth_sessions_expires_at_idx" ON "auth_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "auth_refresh_tokens_family_id_idx" ON "auth_refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "auth_refresh_tokens_user_id_idx" ON "auth_refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "auth_refresh_tokens_family_expires_at_idx" ON "auth_refresh_tokens"("family_expires_at");

-- CreateIndex
CREATE INDEX "auth_email_tokens_user_id_purpose_idx" ON "auth_email_tokens"("user_id", "purpose");

-- CreateIndex
CREATE INDEX "auth_email_tokens_expires_at_idx" ON "auth_email_tokens"("expires_at");

-- CreateIndex
CREATE INDEX "maternal_profiles_created_by_server_updated_at_idx" ON "maternal_profiles"("created_by", "server_updated_at");

-- CreateIndex
CREATE INDEX "pph_cases_midwife_id_server_updated_at_idx" ON "pph_cases"("midwife_id", "server_updated_at");

-- CreateIndex
CREATE INDEX "pph_cases_status_idx" ON "pph_cases"("status");

-- CreateIndex
CREATE INDEX "interventions_pph_case_id_idx" ON "interventions"("pph_case_id");

-- CreateIndex
CREATE INDEX "interventions_performed_by_server_updated_at_idx" ON "interventions"("performed_by", "server_updated_at");

-- CreateIndex
CREATE INDEX "vital_signs_pph_case_id_idx" ON "vital_signs"("pph_case_id");

-- CreateIndex
CREATE INDEX "vital_signs_recorded_by_server_updated_at_idx" ON "vital_signs"("recorded_by", "server_updated_at");

-- CreateIndex
CREATE INDEX "identification_checks_pph_case_id_check_number_idx" ON "identification_checks"("pph_case_id", "check_number");

-- CreateIndex
CREATE INDEX "identification_checks_recorded_by_server_updated_at_idx" ON "identification_checks"("recorded_by", "server_updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "training_content_title_key" ON "training_content"("title");

-- CreateIndex
CREATE INDEX "training_content_stage_sequence_order_idx" ON "training_content"("stage", "sequence_order");

-- CreateIndex
CREATE INDEX "training_content_updated_at_idx" ON "training_content"("updated_at");

-- CreateIndex
CREATE INDEX "training_progress_user_id_server_updated_at_idx" ON "training_progress"("user_id", "server_updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "training_progress_user_id_content_id_key" ON "training_progress"("user_id", "content_id");

-- CreateIndex
CREATE INDEX "training_assessments_user_id_server_updated_at_idx" ON "training_assessments"("user_id", "server_updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_identifier_key" ON "certificates"("identifier");

-- CreateIndex
CREATE INDEX "certificates_user_id_server_updated_at_idx" ON "certificates"("user_id", "server_updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_user_id_certificate_type_key" ON "certificates"("user_id", "certificate_type");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_created_at_idx" ON "audit_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at");

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_refresh_tokens" ADD CONSTRAINT "auth_refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_email_tokens" ADD CONSTRAINT "auth_email_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maternal_profiles" ADD CONSTRAINT "maternal_profiles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pph_cases" ADD CONSTRAINT "pph_cases_midwife_id_fkey" FOREIGN KEY ("midwife_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pph_cases" ADD CONSTRAINT "pph_cases_maternal_profile_id_fkey" FOREIGN KEY ("maternal_profile_id") REFERENCES "maternal_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_pph_case_id_fkey" FOREIGN KEY ("pph_case_id") REFERENCES "pph_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_performed_by_fkey" FOREIGN KEY ("performed_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vital_signs" ADD CONSTRAINT "vital_signs_pph_case_id_fkey" FOREIGN KEY ("pph_case_id") REFERENCES "pph_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vital_signs" ADD CONSTRAINT "vital_signs_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identification_checks" ADD CONSTRAINT "identification_checks_pph_case_id_fkey" FOREIGN KEY ("pph_case_id") REFERENCES "pph_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identification_checks" ADD CONSTRAINT "identification_checks_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_progress" ADD CONSTRAINT "training_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_progress" ADD CONSTRAINT "training_progress_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "training_content"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_assessments" ADD CONSTRAINT "training_assessments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_assessments" ADD CONSTRAINT "training_assessments_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "training_content"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
