import { Injectable } from '@nestjs/common';
import { Prisma, type User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './user.types.js';
import type { UpdateProfile } from './users.schemas.js';

export class EmailTakenError extends Error {}

export interface NewUser {
  email: string;
  passwordHash: string;
  fullName: string;
  phone?: string | null;
  professionalRole?: string | null;
  facilityLocation?: string | null;
}

/** All queries on `users`. The password hash never leaves this class except to the credential checks. */
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: NewUser): Promise<User> {
    try {
      return await this.prisma.user.create({ data });
    } catch (error) {
      // Insert and map the unique violation: a lookup first would race.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new EmailTakenError();
      throw error;
    }
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  /** The signed-in identity, or null for an unknown or deactivated account. */
  async findAuthUser(id: string): Promise<AuthUser | null> {
    if (!isUuid(id)) return null;
    const user = await this.prisma.user.findFirst({
      where: { id, isActive: true },
      select: { id: true, email: true, role: true },
    });
    return user;
  }

  async findCredentials(email: string): Promise<{ user: User; passwordHash: string } | null> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user?.passwordHash || !user.isActive) return null;
    return { user, passwordHash: user.passwordHash };
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { passwordHash } });
  }

  async touchLastLogin(id: string): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { lastLoginAt: new Date() } });
  }

  updateProfile(id: string, changes: UpdateProfile): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data: {
        fullName: changes.full_name,
        phone: changes.phone,
        professionalRole: changes.professional_role,
        yearsOfExperience: changes.years_of_experience,
        facilityLocation: changes.facility_location,
        currentTrainingStage: changes.current_training_stage,
        trainingCompletionPercentage: changes.training_completion_percentage,
        avatarUrl: changes.avatar_url,
        bio: changes.bio,
        voiceEnabled: changes.voice_enabled,
        voiceLanguage: changes.voice_language,
        voiceSpeed: changes.voice_speed,
      },
    });
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);
