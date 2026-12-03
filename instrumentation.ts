import * as Sentry from '@sentry/nextjs'
import { sentryOptions } from '@/lib/observability/sentry'

// Server and edge error tracking (P3-7); a no-op unless NEXT_PUBLIC_SENTRY_DSN is set.
export async function register() {
  const opts = sentryOptions()
  if (opts) Sentry.init(opts)
}

export const onRequestError = Sentry.captureRequestError
