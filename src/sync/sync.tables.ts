import { col, type ColumnSpec } from './sync.columns.js';

/** Tables the app syncs, in the order a pull returns them (parents before children). */
export const SYNC_TABLES = [
  'maternal_profiles',
  'pph_cases',
  'interventions',
  'vital_signs',
  'identification_checks',
  'training_progress',
  'training_assessments',
  'certificates',
] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

/** The parent a row must point at, and which must belong to the same user. */
export interface ParentRef {
  column: string;
  model: 'pphCase' | 'maternalProfile';
  ownerField: 'midwifeId' | 'createdById';
  /** A null reference is allowed (e.g. a case with no maternal profile yet). */
  optional?: boolean;
}

export interface TableSpec {
  table: SyncTable;
  /** Prisma model accessor on the client. */
  model:
    | 'maternalProfile'
    | 'pphCase'
    | 'intervention'
    | 'vitalSign'
    | 'identificationCheck'
    | 'trainingProgress'
    | 'trainingAssessment'
    | 'certificate';
  /** Prisma field that holds the owning user; the server sets it, whatever the app sent. */
  ownerField: string;
  ownerColumn: string;
  /** Columns other than `id` and the owner. */
  columns: ColumnSpec[];
  parents?: ParentRef[];
  /**
   * A unique key besides `id` (Prisma compound unique name and fields). Two
   * devices can create the same logical row with different ids (progress on
   * one content item); the write then lands on the existing row.
   */
  naturalKey?: { name: string; fields: string[] };
  /** When the natural key matches, keep the first row instead of updating it (certificates are issued once). */
  naturalKeyKeepsFirst?: boolean;
  /** The server writes these rows; a push is refused (certificates are issued by POST /training/progression). */
  pullOnly?: boolean;
  /** Whether the row has a client `updated_at` column the app sends (used for last-write-wins). */
  hasClientUpdatedAt?: boolean;
}

const caseRef: ParentRef = { column: 'pph_case_id', model: 'pphCase', ownerField: 'midwifeId' };

export const TABLES: Record<SyncTable, TableSpec> = {
  maternal_profiles: {
    table: 'maternal_profiles',
    model: 'maternalProfile',
    ownerField: 'createdById',
    ownerColumn: 'created_by',
    hasClientUpdatedAt: true,
    columns: [
      col('patient_id', 'patientId', 'text', { max: 120 }),
      col('patient_name', 'patientName', 'text', { max: 200 }),
      col('age', 'age', 'int', { min: 1, maxValue: 119 }),
      col('parity', 'parity', 'int', { min: 0, maxValue: 30 }),
      col('gestational_age', 'gestationalAge', 'int', { min: 0, maxValue: 50 }),
      col('has_anemia', 'hasAnemia', 'bool', { notNull: true }),
      col('has_pph_history', 'hasPphHistory', 'bool', { notNull: true }),
      col('has_multiple_pregnancy', 'hasMultiplePregnancy', 'bool', { notNull: true }),
      col('has_placenta_previa', 'hasPlacentaPrevia', 'bool', { notNull: true }),
      col('has_hypertension', 'hasHypertension', 'bool', { notNull: true }),
      col('has_prolonged_labor', 'hasProlongedLabor', 'bool', { notNull: true }),
      col('other_risk_factors', 'otherRiskFactors', 'json', { notNull: true }),
      col('risk_level', 'riskLevel', 'text', { max: 20 }),
      col('risk_score', 'riskScore', 'int', { min: 0, maxValue: 1000 }),
      col('created_at', 'createdAt', 'timestamp', { notNull: true }),
      col('updated_at', 'updatedAt', 'timestamp', { notNull: true }),
      col('deleted_at', 'deletedAt', 'timestamp'),
    ],
  },

  pph_cases: {
    table: 'pph_cases',
    model: 'pphCase',
    ownerField: 'midwifeId',
    ownerColumn: 'midwife_id',
    hasClientUpdatedAt: true,
    parents: [{ column: 'maternal_profile_id', model: 'maternalProfile', ownerField: 'createdById', optional: true }],
    columns: [
      col('maternal_profile_id', 'maternalProfileId', 'uuid'),
      col('case_number', 'caseNumber', 'text', { max: 60 }),
      col('delivery_time', 'deliveryTime', 'timestamp'),
      col('pph_detected_time', 'pphDetectedTime', 'timestamp'),
      col('status', 'status', 'text', { max: 40, notNull: true }),
      col('phase', 'phase', 'text', { max: 40, notNull: true }),
      col('blood_loss_ml', 'bloodLossMl', 'int', { min: 0, maxValue: 20000, notNull: true }),
      col('shock_index', 'shockIndex', 'float', { min: 0, maxValue: 20 }),
      col('outcome', 'outcome', 'text', { max: 40 }),
      col('emotive_completed', 'emotiveCompleted', 'bool', { notNull: true }),
      col('pph_detected', 'pphDetected', 'bool', { notNull: true }),
      col('cause_tone', 'causeTone', 'bool', { notNull: true }),
      col('cause_trauma', 'causeTrauma', 'bool', { notNull: true }),
      col('cause_tissue', 'causeTissue', 'bool', { notNull: true }),
      col('cause_thrombin', 'causeThrombin', 'bool', { notNull: true }),
      col('escalated', 'escalated', 'bool', { notNull: true }),
      col('escalation_time', 'escalationTime', 'timestamp'),
      col('escalation_notes', 'escalationNotes', 'text', { max: 5000 }),
      col('notes', 'notes', 'text', { max: 10000 }),
      col('documentation_notes', 'documentationNotes', 'text', { max: 10000 }),
      col('follow_up_recommendations', 'followUpRecommendations', 'text', { max: 5000 }),
      col('lessons_learned', 'lessonsLearned', 'text', { max: 5000 }),
      col('referral_facility', 'referralFacility', 'text', { max: 200 }),
      col('referral_contact', 'referralContact', 'text', { max: 200 }),
      col('documented_by', 'documentedBy', 'text', { max: 200 }),
      col('documented_at', 'documentedAt', 'timestamp'),
      col('started_at', 'startedAt', 'timestamp'),
      col('ended_at', 'endedAt', 'timestamp'),
      col('monitoring_started_at', 'monitoringStartedAt', 'timestamp'),
      col('monitoring_ended_at', 'monitoringEndedAt', 'timestamp'),
      col('last_check_time', 'lastCheckTime', 'timestamp'),
      col('check_count', 'checkCount', 'int', { min: 0, maxValue: 100, notNull: true }),
      col('created_at', 'createdAt', 'timestamp', { notNull: true }),
      col('updated_at', 'updatedAt', 'timestamp', { notNull: true }),
      col('deleted_at', 'deletedAt', 'timestamp'),
    ],
  },

  interventions: {
    table: 'interventions',
    model: 'intervention',
    ownerField: 'performedById',
    ownerColumn: 'performed_by',
    parents: [caseRef],
    columns: [
      col('pph_case_id', 'pphCaseId', 'uuid', { required: true }),
      col('type', 'type', 'text', { max: 60 }),
      col('name', 'name', 'text', { max: 200 }),
      col('category', 'category', 'text', { max: 60 }),
      col('performed_at', 'performedAt', 'timestamp'),
      col('dosage', 'dosage', 'text', { max: 120 }),
      col('route', 'route', 'text', { max: 60 }),
      col('response', 'response', 'text', { max: 2000 }),
      col('notes', 'notes', 'text', { max: 5000 }),
      col('is_completed', 'isCompleted', 'bool', { notNull: true }),
      col('order_sequence', 'orderSequence', 'int', { min: 0, maxValue: 1000 }),
      col('updated_at', 'updatedAt', 'timestamp', { notNull: true }),
      col('deleted_at', 'deletedAt', 'timestamp'),
    ],
  },

  vital_signs: {
    table: 'vital_signs',
    model: 'vitalSign',
    ownerField: 'recordedById',
    ownerColumn: 'recorded_by',
    parents: [caseRef],
    columns: [
      col('pph_case_id', 'pphCaseId', 'uuid', { required: true }),
      col('heart_rate', 'heartRate', 'int', { min: 0, maxValue: 300 }),
      col('systolic_bp', 'systolicBp', 'int', { min: 0, maxValue: 300 }),
      col('diastolic_bp', 'diastolicBp', 'int', { min: 0, maxValue: 200 }),
      col('shock_index', 'shockIndex', 'float', { min: 0, maxValue: 20 }),
      col('temperature', 'temperature', 'float', { min: 25, maxValue: 45 }),
      col('respiratory_rate', 'respiratoryRate', 'int', { min: 0, maxValue: 80 }),
      col('spo2', 'spo2', 'int', { min: 0, maxValue: 100 }),
      col('blood_loss_ml', 'bloodLossMl', 'int', { min: 0, maxValue: 20000 }),
      col('blood_loss_method', 'bloodLossMethod', 'text', { max: 40 }),
      col('blood_loss_image_uri', 'bloodLossImageUri', 'text', { max: 2048 }),
      col('recorded_at', 'recordedAt', 'timestamp'),
      col('updated_at', 'updatedAt', 'timestamp', { notNull: true }),
      col('deleted_at', 'deletedAt', 'timestamp'),
    ],
  },

  identification_checks: {
    table: 'identification_checks',
    model: 'identificationCheck',
    ownerField: 'recordedById',
    ownerColumn: 'recorded_by',
    parents: [caseRef],
    columns: [
      col('pph_case_id', 'pphCaseId', 'uuid', { required: true }),
      col('check_number', 'checkNumber', 'int', { required: true, min: 1, maxValue: 8 }),
      col('check_time', 'checkTime', 'timestamp', { required: true }),
      col('blood_loss_this_check', 'bloodLossThisCheck', 'int', { required: true, min: 0, maxValue: 20000 }),
      col('cumulative_blood_loss', 'cumulativeBloodLoss', 'int', { required: true, min: 0, maxValue: 20000 }),
      col('pph_detected', 'pphDetected', 'bool', { notNull: true }),
      col('heart_rate', 'heartRate', 'int', { min: 30, maxValue: 300 }),
      col('systolic_bp', 'systolicBp', 'int', { min: 50, maxValue: 300 }),
      col('diastolic_bp', 'diastolicBp', 'int', { min: 30, maxValue: 200 }),
      col('shock_index', 'shockIndex', 'float', { min: 0, maxValue: 20 }),
      col('temperature', 'temperature', 'float', { min: 30, maxValue: 45 }),
      col('respiratory_rate', 'respiratoryRate', 'int', { min: 0, maxValue: 60 }),
      col('spo2', 'spo2', 'int', { min: 0, maxValue: 100 }),
      col('notes', 'notes', 'text', { max: 5000 }),
      col('created_at', 'createdAt', 'timestamp', { notNull: true }),
      col('updated_at', 'updatedAt', 'timestamp', { notNull: true }),
      col('deleted_at', 'deletedAt', 'timestamp'),
    ],
  },

  training_progress: {
    table: 'training_progress',
    model: 'trainingProgress',
    ownerField: 'userId',
    ownerColumn: 'user_id',
    naturalKey: { name: 'userId_contentId', fields: ['userId', 'contentId'] },
    columns: [
      col('content_id', 'contentId', 'uuid', { required: true }),
      col('status', 'status', 'text', { max: 40, notNull: true }),
      col('time_spent_seconds', 'timeSpentSeconds', 'int', { min: 0, maxValue: 10_000_000, notNull: true }),
      col('last_accessed_at', 'lastAccessedAt', 'timestamp'),
      col('completed_at', 'completedAt', 'timestamp'),
      col('updated_at', 'updatedAt', 'timestamp', { notNull: true }),
      col('deleted_at', 'deletedAt', 'timestamp'),
    ],
  },

  training_assessments: {
    table: 'training_assessments',
    model: 'trainingAssessment',
    ownerField: 'userId',
    ownerColumn: 'user_id',
    columns: [
      col('content_id', 'contentId', 'uuid', { required: true }),
      col('score', 'score', 'float', { required: true, min: 0, maxValue: 100 }),
      col('is_passed', 'isPassed', 'bool', { required: true }),
      col('attempt_number', 'attemptNumber', 'int', { required: true, min: 1, maxValue: 10_000 }),
      col('time_taken_seconds', 'timeTakenSeconds', 'int', { min: 0, maxValue: 10_000_000 }),
      col('assessment_data', 'assessmentData', 'json'),
      col('created_at', 'createdAt', 'timestamp', { notNull: true }),
      col('updated_at', 'updatedAt', 'timestamp', { notNull: true }),
      col('deleted_at', 'deletedAt', 'timestamp'),
    ],
  },

  certificates: {
    table: 'certificates',
    model: 'certificate',
    ownerField: 'userId',
    ownerColumn: 'user_id',
    pullOnly: true,
    naturalKey: { name: 'userId_certificateType', fields: ['userId', 'certificateType'] },
    naturalKeyKeepsFirst: true,
    columns: [
      col('certificate_type', 'certificateType', 'text', { required: true, max: 120 }),
      col('issue_date', 'issueDate', 'timestamp', { required: true }),
      col('score', 'score', 'float', { min: 0, maxValue: 100 }),
      col('certificate_url', 'certificateUrl', 'text', { max: 2048 }),
      col('identifier', 'identifier', 'text', { required: true, max: 60 }),
      col('created_at', 'createdAt', 'timestamp', { notNull: true }),
      col('updated_at', 'updatedAt', 'timestamp', { notNull: true }),
      col('deleted_at', 'deletedAt', 'timestamp'),
    ],
  },
};
