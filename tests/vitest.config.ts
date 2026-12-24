import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
      {
        extends: true,
        test: { name: 'db', include: ['tests/db/**/*.test.ts'], globalSetup: ['tests/db/setup.ts'], fileParallelism: false, testTimeout: 20_000, hookTimeout: 60_000 },
      },
    ],
  },
})
