import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

// Unit tests only. Integration tests (need local Supabase) live in vitest.integration.config.ts.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
      // `server-only` throws outside a React Server build; stub it for tests.
      'server-only': path.resolve(__dirname, 'tests/stubs/server-only.ts'),
    },
  },
  test: {
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    exclude: ['tests/e2e/**', 'tests/integration/**', 'node_modules/**', '.claude/**', '.claire/**'],
    // `.ts` tests run in node, `.tsx` (component) tests in jsdom. `npx vitest run` runs both projects.
    projects: [
      { extends: true, test: { name: 'unit', environment: 'node', include: ['**/*.test.ts'] } },
      { extends: true, test: { name: 'dom', environment: 'jsdom', include: ['**/*.test.tsx'] } },
    ],
  },
})
