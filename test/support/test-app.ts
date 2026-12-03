import type { INestApplication } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { createTestDatabase, type TestDatabase } from './test-db.js';

export interface TestApp {
  app: INestApplication;
  db: TestDatabase;
  close(): Promise<void>;
}

/** The real AppModule on a fresh database, configured as main.ts does. */
export async function createTestApp(label: string): Promise<TestApp> {
  const db = await createTestDatabase(label);
  process.env.DATABASE_URL = db.url;
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET ??= 'test-secret-that-is-at-least-32-bytes-long!!';
  process.env.PASSWORD_RESET_URL = 'http://localhost:3000/reset-password';

  // Imported after the env is set: module options are read when the module file loads.
  const { AppModule } = await import('../../src/app.module.js');
  const { configureApp } = await import('../../src/configure-app.js');

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    // The default scrypt cost (~0.3 s, 128 MiB per hash) only slows tests down.
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .overrideProvider(ThrottlerGuard)
    .useValue({ canActivate: () => true })
    .compile();

  const app = moduleRef.createNestApplication({ bodyParser: false });
  configureApp(app);
  await app.init();

  return {
    app,
    db,
    close: async () => {
      await app.close();
      await db.drop();
    },
  };
}
