import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
      JWT_ACCESS_SECRET: 'vitest-access-secret',
      JWT_REFRESH_SECRET: 'vitest-refresh-secret',
      TWO_FACTOR_SESSION_SECRET: 'vitest-2fa-secret',
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules/', '**/*.config.*', '**/dist/**', 'prisma/**'],
    },
    include: ['src/**/*.test.js', 'src/**/*.spec.js'],
    testTimeout: 30000,
  },
});