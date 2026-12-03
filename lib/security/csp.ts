/**
 * Content-Security-Policy (P2-14). Built per request in `proxy.ts` with a fresh nonce: Next.js reads the nonce
 * from the request's CSP header and stamps it on its own scripts, and `'strict-dynamic'` lets those load chunks.
 *
 * Styles stay `'unsafe-inline'`: the app uses inline style attributes and `<style>` tags throughout, and a
 * style nonce would disable `'unsafe-inline'` (style attributes cannot carry a nonce).
 */
export interface CspOptions {
  nonce: string
  /** NEXT_PUBLIC_SUPABASE_URL: REST/Auth/Storage over https, Realtime over wss. */
  supabaseUrl: string | undefined
  /** next dev: React needs eval for debugging and Turbopack HMR uses a websocket. */
  dev: boolean
  /** Sentry ingest origin when error tracking is on (P3-7). */
  sentryOrigin?: string | null
}

export const CSP_HEADER = 'Content-Security-Policy'
export const CSP_REPORT_ONLY_HEADER = 'Content-Security-Policy-Report-Only'

/** Report-only while rolling out (CSP_REPORT_ONLY=1); enforced otherwise. */
export function cspHeaderName(env: Record<string, string | undefined> = process.env): string {
  return env.CSP_REPORT_ONLY === '1' ? CSP_REPORT_ONLY_HEADER : CSP_HEADER
}

export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes))
}

export function buildCsp({ nonce, supabaseUrl, dev, sentryOrigin }: CspOptions): string {
  const supabase: string[] = []
  if (supabaseUrl) {
    try {
      const u = new URL(supabaseUrl)
      supabase.push(u.origin, `${u.protocol === 'https:' ? 'wss:' : 'ws:'}//${u.host}`)
    } catch { /* malformed env: leave Supabase out rather than widen the policy */ }
  }
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
    // Article bodies and club branding may reference images on other https hosts.
    'img-src': ["'self'", 'data:', 'blob:', 'https:', ...supabase.slice(0, 1)],
    'connect-src': ["'self'", ...supabase, ...(sentryOrigin ? [sentryOrigin] : []), ...(dev ? ['ws:'] : [])],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
  }
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${[...new Set(v)].join(' ')}`)
  if (!dev) parts.push('upgrade-insecure-requests')
  return parts.join('; ')
}
