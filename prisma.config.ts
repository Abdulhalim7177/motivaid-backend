import { defineConfig } from 'prisma/config';

// Load .env for CLI commands (migrate, generate, seed) without an extra dependency.
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on the real environment (CI, containers).
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
});
