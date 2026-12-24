import { defineConfig } from '@playwright/test'

/**
 * Flows F1 to F7 in a browser, against the built app: npm run build && npm run test:e2e
 * They run on a stack of their own (another folder, another port), one after the other, because they share its clock.
 */
const PORT = 3100

export default defineConfig({
  testDir: 'e2e',
  outputDir: '../test-results',
  workers: 1,
  fullyParallel: false,
  timeout: 300_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://localhost:${PORT}`, timezoneId: 'America/New_York', locale: 'en-US', trace: 'retain-on-failure', actionTimeout: 15_000 },
  webServer: {
    command: 'npm run stack -- --built --fresh',
    url: `http://localhost:${PORT}/api/health`,
    cwd: '..',
    env: { PORT: String(PORT), LOCAL_DIR: '.local/e2e' },
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
})
