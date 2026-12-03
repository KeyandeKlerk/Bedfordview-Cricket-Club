import * as Sentry from '@sentry/nextjs'
import { sentryOptions } from '@/lib/observability/sentry'

// Browser error tracking (P3-7); a no-op unless NEXT_PUBLIC_SENTRY_DSN is set. NEXT_PUBLIC_* values are inlined
// at build time, so they are passed explicitly.
const opts = sentryOptions({
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE,
  NEXT_PUBLIC_CLUB_SLUG: process.env.NEXT_PUBLIC_CLUB_SLUG,
  NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
  NODE_ENV: process.env.NODE_ENV,
})
if (opts) Sentry.init(opts)

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
