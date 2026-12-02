import { defineConfig, devices } from '@playwright/test'
import { BASE_URL, E2E_PORT, localStack } from './tests/e2e/helpers/env'
import { PERSONAS, authFile } from './tests/e2e/helpers/personas'

/**
 * E2E journeys against the REAL local Supabase stack (no mocks).
 *   npm run db:reset && npx playwright test
 *
 * - `setup` signs every seeded persona in through /login and saves tests/e2e/.auth/<persona>.json.
 * - `anon` runs tests/e2e/anon/** with no session; each persona project runs tests/e2e/<persona>/**
 *   with that persona's storageState (specs open extra contexts for other personas when a journey needs them).
 * - Specs mutate the database, so the whole suite runs serially (workers: 1). Each mutating spec creates its own
 *   fixtures through lib/db and restores any club_settings / entitlements it changes.
 *
 * Server: CI (or E2E_PROD=1) serves the production build (`npm run build` first); locally `next dev`.
 * Port 3100 so it never collides with other local dev servers. An already-running healthy server on 3100 is reused
 * outside CI.
 */
const stack = localStack()
const prod = !!process.env.CI || !!process.env.E2E_PROD

const desktop = devices['Desktop Chrome']

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0, // specs are serial and create state: a retry would mask the first failure
  workers: 1,
  reporter: [['html', { open: 'never' }], ['list']],
  timeout: 90_000,
  expect: { timeout: 15_000 },

  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 45_000,
  },

  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: { ...desktop } },
    { name: 'anon', testMatch: /anon\/.*\.spec\.ts/, use: { ...desktop } },
    ...PERSONAS.map((p) => ({
      name: p,
      testMatch: new RegExp(`${p}/.*\\.spec\\.ts`),
      use: { ...desktop, storageState: authFile(p) },
      dependencies: ['setup'],
    })),
  ],

  webServer: {
    command: prod ? `npm run start -- -p ${E2E_PORT}` : `npm run dev -- -p ${E2E_PORT}`,
    // A page that renders through the app + database: only a healthy server is reused.
    url: `${BASE_URL}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: stack.url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: stack.anonKey,
      SUPABASE_SERVICE_ROLE_KEY: stack.serviceKey,
      NEXT_PUBLIC_SITE_URL: BASE_URL,
    },
  },
})
