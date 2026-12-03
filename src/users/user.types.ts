import type { User, UserRole } from '../generated/prisma/client.js';

/** The signed-in user, loaded on every request by JwtAuth. */
export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
}

/** The profile as the mobile app stores it (snake_case, matches its SQLite `profiles` row). */
export interface ProfileResponse {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  professional_role: string | null;
  years_of_experience: number | null;
  facility_location: string | null;
  current_training_stage: string;
  training_completion_percentage: number;
  avatar_url: string | null;
  bio: string | null;
  is_active: boolean;
  voice_enabled: boolean;
  voice_language: string;
  voice_speed: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export function toProfileResponse(user: User): ProfileResponse {
  return {
    id: user.id,
    email: user.email,
    full_name: user.fullName,
    phone: user.phone,
    role: user.role,
    professional_role: user.professionalRole,
    years_of_experience: user.yearsOfExperience,
    facility_location: user.facilityLocation,
    current_training_stage: user.currentTrainingStage,
    training_completion_percentage: user.trainingCompletionPercentage,
    avatar_url: user.avatarUrl,
    bio: user.bio,
    is_active: user.isActive,
    voice_enabled: user.voiceEnabled,
    voice_language: user.voiceLanguage,
    voice_speed: user.voiceSpeed,
    last_login_at: user.lastLoginAt?.toISOString() ?? null,
    created_at: user.createdAt.toISOString(),
    updated_at: user.updatedAt.toISOString(),
  };
}
