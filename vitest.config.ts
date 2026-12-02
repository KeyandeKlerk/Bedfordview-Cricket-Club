import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

const alias = {
  '@': path.resolve(__dirname, '.'),
  // `server-only` throws outside a React Server build; stub it for tests.
  'server-only': path.resolve(__dirname, 'tests/stubs/server-only.ts'),
}
const exclude = ['tests/e2e/**', 'node_modules/**', '.claude/**', '.claire/**']

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: {
    globals: true,
    // Root-only option in Vitest 3 (not allowed per project); needed so integration files run serially.
    fileParallelism: false,
    projects: [
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          name: 'unit',
          globals: true,
          environment: 'node',
          setupFiles: ['./vitest.setup.ts'],
          include: ['**/*.test.{ts,tsx}'],
          exclude: [...exclude, 'tests/integration/**'],
          environmentMatchGlobs: [['**/*.test.tsx', 'jsdom']],
        },
      },
      {
        resolve: { alias },
        test: {
          name: 'integration',
          globals: true,
          environment: 'node',
          include: ['tests/integration/**/*.test.ts'],
          testTimeout: 20000,
        },
      },
    ],
  },
})
