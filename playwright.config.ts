import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 2,
  timeout: 25000,
  use: {
    baseURL: 'http://127.0.0.1:4174',
    viewport: { width: 1366, height: 880 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node server/index.ts',
    env: { PORT: '4174', DATABASE: ':memory:' },
    url: 'http://127.0.0.1:4174',
    reuseExistingServer: false,
  },
})
