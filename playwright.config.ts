import { defineConfig, devices } from '@playwright/test'

const appUrl = 'http://127.0.0.1:5173'
const live = process.env.E2E_LIVE === '1'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  workers: 1,
  timeout: 60_000,
  use: {
    ...devices['Pixel 7'],
    baseURL: appUrl,
    channel: process.env.E2E_BROWSER || undefined,
    actionTimeout: 10_000,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --strictPort',
    url: appUrl,
    reuseExistingServer: false,
    env: live ? {} : {
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'test-only-public-key',
    },
  },
})
