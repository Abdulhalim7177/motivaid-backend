import { col } from './sync.columns.js';

/** Profile fields the app may push (its SQLite `profiles` row). Email, role and active state are not among them. */
export const PROFILE_COLUMNS = [
  col('full_name', 'fullName', 'text', { max: 120, notNull: true }),
  col('phone', 'phone', 'text', { max: 40 }),
  col('professional_role', 'professionalRole', 'text', { max: 80 }),
  col('years_of_experience', 'yearsOfExperience', 'int', { min: 0, maxValue: 80 }),
  col('facility_location', 'facilityLocation', 'text', { max: 160 }),
  col('current_training_stage', 'currentTrainingStage', 'text', { max: 20, notNull: true }),
  col('training_completion_percentage', 'trainingCompletionPercentage', 'int', { min: 0, maxValue: 100, notNull: true }),
  col('avatar_url', 'avatarUrl', 'text', { max: 2048 }),
  col('bio', 'bio', 'text', { max: 1000 }),
  col('voice_enabled', 'voiceEnabled', 'bool', { notNull: true }),
  col('voice_language', 'voiceLanguage', 'text', { max: 20, notNull: true }),
  col('voice_speed', 'voiceSpeed', 'float', { min: 0.25, maxValue: 3, notNull: true }),
];
