import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type EmailTokenPurpose,
  type EmailTokenRecord,
  type EmailTokenStore,
  type MfaState,
  type RefreshTokenRecord,
  type RefreshTokenStore,
  type SessionRecord,
  type SessionStore,
} from '@nestjs/authentication';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Most outstanding email tokens (password reset links) kept; the soonest to expire go first. */
const DEFAULT_MAX_PENDING_EMAIL_TOKENS = 10_000;

const json = (value: unknown) =>
  value === undefined ? undefined : (value as Prisma.InputJsonValue);

/**
 * Keeps @nestjs/authentication's state in Postgres: sessions (used by password
 * reset to sign users out), refresh-token families, and password reset links.
 *
 * Every rule the package's contract states is a single conditional statement
 * here (no read-then-write), and `test/auth-store.contract.e2e-spec.ts` runs
 * the package's own contract suite, concurrency cases included, against it.
 */
@Injectable()
export class PrismaAuthStore implements SessionStore, RefreshTokenStore, EmailTokenStore {
  maxPendingEmailTokens = DEFAULT_MAX_PENDING_EMAIL_TOKENS;

  constructor(
    private readonly prisma: PrismaService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ sessions: this, refreshTokens: this, emailTokens: this });
  }

  // ---------------------------------------------------------------- sessions

  async getSession(id: string): Promise<SessionRecord | undefined> {
    const row = await this.prisma.authSession.findUnique({ where: { id } });
    if (!row) return undefined;
    return {
      id: row.id,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      lastActiveAt: row.lastActiveAt,
      ...(row.mfa != null && { mfa: row.mfa as unknown as MfaState }),
      ...(row.metadata != null && { metadata: row.metadata as Record<string, unknown> }),
    };
  }

  async createSession(record: SessionRecord): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.authSession.deleteMany({ where: { expiresAt: { lte: record.createdAt } } }),
      this.prisma.authSession.create({
        data: {
          id: record.id,
          userId: record.userId,
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
          lastActiveAt: record.lastActiveAt,
          mfa: json(record.mfa),
          metadata: json(record.metadata),
        },
      }),
    ]);
  }

  async touchSession(id: string, lastActiveAt: Date): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { id, lastActiveAt: { lt: lastActiveAt } },
      data: { lastActiveAt },
    });
  }

  async deleteSession(id: string): Promise<boolean> {
    const { count } = await this.prisma.authSession.deleteMany({ where: { id } });
    return count > 0;
  }

  async listUserSessions(userId: string): Promise<SessionRecord[]> {
    const rows = await this.prisma.authSession.findMany({ where: { userId } });
    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      lastActiveAt: row.lastActiveAt,
      ...(row.mfa != null && { mfa: row.mfa as unknown as MfaState }),
      ...(row.metadata != null && { metadata: row.metadata as Record<string, unknown> }),
    }));
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.prisma.authSession.deleteMany({ where: { userId } });
  }

  // ---------------------------------------------------------- refresh tokens

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const row = await this.prisma.authRefreshToken.findUnique({ where: { id } });
    if (!row) return undefined;
    return {
      id: row.id,
      familyId: row.familyId,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      familyExpiresAt: row.familyExpiresAt,
      ...(row.usedAt && { usedAt: row.usedAt }),
      ...(row.claims != null && { claims: row.claims as Record<string, unknown> }),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.prisma.$transaction([
      // Families past their absolute lifetime can't be refreshed: drop them and their revocation.
      this.prisma.authRefreshToken.deleteMany({ where: { familyExpiresAt: { lte: record.createdAt } } }),
      this.prisma.authRefreshToken.create({
        data: {
          id: record.id,
          familyId: record.familyId,
          userId: record.userId,
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
          familyExpiresAt: record.familyExpiresAt,
          usedAt: record.usedAt,
          claims: json(record.claims),
        },
      }),
    ]);
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    // One conditional write: of concurrent calls, exactly one sees count === 1.
    const { count } = await this.prisma.authRefreshToken.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    });
    return count === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.prisma.authRevokedFamily.createMany({ data: [{ familyId }], skipDuplicates: true });
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    const row = await this.prisma.authRevokedFamily.findUnique({ where: { familyId } });
    return row !== null;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    // One statement, so a family created while it runs is either revoked or untouched, never half.
    await this.prisma.$executeRaw`
      INSERT INTO auth_revoked_families (family_id)
      SELECT DISTINCT family_id FROM auth_refresh_tokens WHERE user_id = ${userId}
      ON CONFLICT (family_id) DO NOTHING`;
  }

  // ------------------------------------------------------------ email tokens

  async saveEmailToken(record: EmailTokenRecord): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.authEmailToken.deleteMany({ where: { expiresAt: { lte: record.createdAt } } }),
      this.prisma.authEmailToken.create({
        data: {
          id: record.id,
          purpose: record.purpose,
          userId: record.userId,
          email: record.email,
          fingerprint: record.fingerprint,
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
        },
      }),
      // Past the cap, drop the tokens that expire first (anyone can request a reset link).
      this.prisma.$executeRaw`
        DELETE FROM auth_email_tokens WHERE id IN (
          SELECT id FROM auth_email_tokens WHERE purpose = ${record.purpose}
          ORDER BY expires_at DESC, created_at DESC
          OFFSET ${this.maxPendingEmailTokens})`,
    ]);
  }

  async consumeEmailToken(id: string, purpose: EmailTokenPurpose): Promise<EmailTokenRecord | undefined> {
    // Atomic get-and-delete: a link works once however many requests present it.
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        purpose: EmailTokenPurpose;
        user_id: string;
        email: string;
        fingerprint: string | null;
        created_at: Date;
        expires_at: Date;
      }[]
    >`DELETE FROM auth_email_tokens WHERE id = ${id} AND purpose = ${purpose} RETURNING *`;
    const row = rows[0];
    if (!row) return undefined;
    return {
      id: row.id,
      purpose: row.purpose,
      userId: row.user_id,
      email: row.email,
      ...(row.fingerprint != null && { fingerprint: row.fingerprint }),
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    };
  }

  async deleteUserEmailTokens(userId: string, purpose: EmailTokenPurpose): Promise<void> {
    await this.prisma.authEmailToken.deleteMany({ where: { userId, purpose } });
  }
}
