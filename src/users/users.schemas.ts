import { z } from 'zod';

const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => trimmed(max).nullable().optional();

/**
 * Fields a user may change on their own profile. Email, role and active state
 * are not here: a user can't promote or re-address themselves.
 */
export const updateProfileSchema = z.strictObject({
  full_name: trimmed(120).min(1).optional(),
  phone: optionalText(40),
  professional_role: optionalText(80),
  years_of_experience: z.number().int().min(0).max(80).nullable().optional(),
  facility_location: optionalText(160),
  current_training_stage: z.enum(['Beginner', 'Intermediate', 'Advanced']).optional(),
  training_completion_percentage: z.number().int().min(0).max(100).optional(),
  avatar_url: optionalText(2048),
  bio: optionalText(1000),
  voice_enabled: z.boolean().optional(),
  voice_language: trimmed(20).min(2).optional(),
  voice_speed: z.number().min(0.25).max(3).optional(),
});

export type UpdateProfile = z.infer<typeof updateProfileSchema>;
