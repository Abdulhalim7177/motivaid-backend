import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Each file creates and migrates its own database.
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
