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
export interface TestAppOptions {
  /** Extra environment for this app (set before the module loads). */
  env?: Record<string, string>;
  /** Providers to replace, e.g. the mail transport with an in-memory mailbox. */
  overrides?: { provide: unknown; useValue: unknown }[];
}

export async function createTestApp(label: string, options: TestAppOptions = {}): Promise<TestApp> {
  const db = await createTestDatabase(label);
  process.env.DATABASE_URL = db.url;
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET ??= 'test-secret-that-is-at-least-32-bytes-long!!';
  process.env.PASSWORD_RESET_URL = 'http://localhost:3000/reset-password';
  const previousEnv = Object.fromEntries(Object.keys(options.env ?? {}).map((k) => [k, process.env[k]]));
  Object.assign(process.env, options.env);

  // Imported after the env is set: module options are read when the module file loads.
  const { AppModule } = await import('../../src/app.module.js');
  const { configureApp } = await import('../../src/configure-app.js');

  let builder = Test.createTestingModule({ imports: [AppModule] })
    // The default scrypt cost (~0.3 s, 128 MiB per hash) only slows tests down.
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .overrideProvider(ThrottlerGuard)
    .useValue({ canActivate: () => true });
  for (const o of options.overrides ?? []) builder = builder.overrideProvider(o.provide as never).useValue(o.useValue);
  const moduleRef = await builder.compile();

  const app = moduleRef.createNestApplication({ bodyParser: false });
  configureApp(app);
  await app.init();

  return {
    app,
    db,
    close: async () => {
      await app.close();
      await db.drop();
      for (const [k, v] of Object.entries(previousEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    },
  };
}
