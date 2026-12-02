import { defineConfig } from 'vitest/config'
import path from 'path'

// Integration tests: need local Supabase (`npm run db:start`, `npm run db:reset`). Run serially.
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
      'server-only': path.resolve(__dirname, 'tests/stubs/server-only.ts'),
    },
  },
  test: {
    name: 'integration',
    globals: true,
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 20000,
  },
})
