import type { AuthenticationStorage } from '@nestjs/authentication';
import type { ConfigService } from '@nestjs/config';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { PrismaAuthStore } from '../src/auth/prisma-auth.store.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestDatabase, type TestDatabase } from './support/test-db.js';

/**
 * Runs @nestjs/authentication's own store contract against the Postgres
 * store: single-use refresh tokens, theft detection, family revocation,
 * atomic reset-link consumption and bounded storage, concurrency included.
 */
const MAX_PENDING = 3;
let db: TestDatabase;
let prisma: PrismaService;

beforeAll(async () => {
  db = await createTestDatabase('authstore');
  prisma = new PrismaService({ getOrThrow: () => db.url } as unknown as ConfigService);
});

afterAll(async () => {
  await prisma.$disconnect();
  await db.drop();
});

const noopStorage = { registerSource: () => undefined } as unknown as AuthenticationStorage;

const cases = authenticationStoreContract(
  async () => {
    // Fresh state per case: the maxPending cases need the pending tables empty.
    await prisma.$executeRawUnsafe(
      'TRUNCATE auth_sessions, auth_refresh_tokens, auth_revoked_families, auth_email_tokens',
    );
    const store = new PrismaAuthStore(prisma, noopStorage);
    store.maxPendingEmailTokens = MAX_PENDING;
    return { sessions: store, refreshTokens: store, emailTokens: store };
  },
  { contracts: ['sessions', 'refreshTokens', 'emailTokens'], concurrent: true, maxPending: MAX_PENDING },
);

describe('PrismaAuthStore contract', () => {
  for (const contractCase of cases) {
    it(contractCase.name, () => contractCase.run());
  }
});
