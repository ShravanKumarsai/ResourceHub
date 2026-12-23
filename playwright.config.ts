import { defineConfig } from '@playwright/test'

const baseURL = process.env.RESOURCEHUB_TEST_URL ?? 'http://127.0.0.1:3540'
export default defineConfig({
  testDir: './e2e',
  timeout: 65_000,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  expect: { timeout: 12_000 },
  use: {
    baseURL, viewport: { width: 390, height: 844 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: process.env.RESOURCEHUB_TEST_URL ? undefined : {
    command: 'pnpm exec next start -H 127.0.0.1 -p 3540',
    url: baseURL,
  },
})
