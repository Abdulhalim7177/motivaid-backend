import type { TrainingContent } from '../generated/prisma/client.js';

/** A training content row as the mobile app stores it (snake_case). */
export const toTrainingContentResponse = (row: TrainingContent) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  content_type: row.contentType,
  stage: row.stage,
  module_type: row.moduleType,
  content_data: row.contentData,
  required_stage: row.requiredStage,
  sequence_order: row.sequenceOrder,
  created_at: row.createdAt.toISOString(),
  updated_at: row.updatedAt.toISOString(),
});
