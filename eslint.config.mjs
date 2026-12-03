import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'

const eslintConfig = [
  ...nextCoreWebVitals,
  {
    ignores: ['.next/**', 'node_modules/**', 'supabase/functions/**', 'tests/lint/**', 'playwright-report/**', 'test-results/**', '.claude/**'],
  },
  {
    files: ['**/*.{ts,tsx,js,jsx,mjs}'],
    ignores: ['lib/db/admin/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/lib/supabase/admin', '**/supabase/admin'],
              message: 'The service-role client may only be imported from lib/db/admin/**.',
            },
          ],
        },
      ],
    },
  },
]

export default eslintConfig
