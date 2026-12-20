import { defineConfig, devices } from '@playwright/test'

// End-to-end tests run against the development environment started with `pnpm dev`
// (client on :5173, server on :8080, PostgreSQL and Mailpit in Docker).
export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.results',
  reporter: [['list'], ['html', { outputFolder: './e2e/.report', open: 'never' }]],
  // PLMS_BASE_URL=http://localhost:8080 runs them against the production mode (`pnpm start`, step 16)
  use: { baseURL: process.env.PLMS_BASE_URL ?? 'http://localhost:5173', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
})
