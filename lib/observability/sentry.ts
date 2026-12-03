/**
 * Sentry options shared by the browser, Node and edge runtimes (P3-7). Off unless NEXT_PUBLIC_SENTRY_DSN is set.
 * Every event carries the club slug (NEXT_PUBLIC_CLUB_SLUG, set by provisioning) so one Sentry project can serve
 * the whole fleet. No PII: cookies and auth headers are dropped and secret query params (the guest order `token`,
 * auth `code` / `token_hash`) are redacted from URLs and breadcrumbs.
 */
type Env = Record<string, string | undefined>

const SECRET_PARAMS = ['token', 'token_hash', 'code', 'access_token', 'refresh_token']

export function sentryDsn(env: Env = process.env): string | null {
  const dsn = env.NEXT_PUBLIC_SENTRY_DSN?.trim()
  return dsn && /^https:\/\/[^@\s]+@[^/\s]+\/\d+$/.test(dsn) ? dsn : null
}

/** The ingest origin a browser posts events to (for the CSP connect-src). */
export function sentryIngestOrigin(dsn: string | null): string | null {
  if (!dsn) return null
  try { return new URL(dsn).origin } catch { return null }
}

export function redactUrl(url: string): string {
  try {
    const u = new URL(url, 'http://x')
    let changed = false
    for (const p of SECRET_PARAMS) if (u.searchParams.has(p)) { u.searchParams.set(p, '[redacted]'); changed = true }
    if (!changed) return url
    return url.startsWith('http') ? u.toString() : `${u.pathname}${u.search}${u.hash}`
  } catch {
    return url
  }
}

type ScrubbableEvent = {
  request?: { url?: string; query_string?: unknown; cookies?: unknown; headers?: Record<string, string> }
  breadcrumbs?: { data?: Record<string, unknown> }[]
  user?: unknown
}

export function scrubEvent<E extends ScrubbableEvent>(event: E): E {
  if (event.request) {
    delete event.request.cookies
    delete event.request.query_string
    if (event.request.url) event.request.url = redactUrl(event.request.url)
    if (event.request.headers) {
      for (const h of Object.keys(event.request.headers)) {
        if (/^(cookie|authorization|apikey|x-supabase-.*)$/i.test(h)) delete event.request.headers[h]
      }
    }
  }
  for (const b of event.breadcrumbs ?? []) {
    for (const k of ['url', 'to', 'from']) {
      const v = b.data?.[k]
      if (typeof v === 'string') b.data![k] = redactUrl(v)
    }
  }
  delete event.user
  return event
}

export function sentryOptions(env: Env = process.env) {
  const dsn = sentryDsn(env)
  if (!dsn) return null
  const rate = Number(env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ?? '0')
  return {
    dsn,
    environment: env.NEXT_PUBLIC_VERCEL_ENV ?? env.VERCEL_ENV ?? env.NODE_ENV,
    sendDefaultPii: false,
    tracesSampleRate: Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : 0,
    initialScope: { tags: { club: env.NEXT_PUBLIC_CLUB_SLUG ?? 'unknown' } },
    beforeSend: <E extends ScrubbableEvent>(event: E) => scrubEvent(event),
    beforeSendTransaction: <E extends ScrubbableEvent>(event: E) => scrubEvent(event),
  }
}
