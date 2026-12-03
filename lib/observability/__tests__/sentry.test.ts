import { describe, expect, it } from 'vitest'
import { redactUrl, scrubEvent, sentryDsn, sentryIngestOrigin, sentryOptions } from '../sentry'
import { buildCsp } from '@/lib/security/csp'

const DSN = 'https://abc123@o42.ingest.de.sentry.io/4507'

describe('sentry options (P3-7)', () => {
  it('off without a valid DSN', () => {
    expect(sentryOptions({})).toBeNull()
    expect(sentryOptions({ NEXT_PUBLIC_SENTRY_DSN: 'not-a-dsn' })).toBeNull()
  })
  it('tags the club, no PII, traces off by default', () => {
    const o = sentryOptions({ NEXT_PUBLIC_SENTRY_DSN: DSN, NEXT_PUBLIC_CLUB_SLUG: 'riverside', VERCEL_ENV: 'production' })!
    expect(o).toMatchObject({ dsn: DSN, sendDefaultPii: false, tracesSampleRate: 0, environment: 'production', initialScope: { tags: { club: 'riverside' } } })
    expect(sentryOptions({ NEXT_PUBLIC_SENTRY_DSN: DSN, NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: '7' })!.tracesSampleRate).toBe(0)
  })
  it('the browser may post to the DSN ingest origin only', () => {
    const origin = sentryIngestOrigin(sentryDsn({ NEXT_PUBLIC_SENTRY_DSN: DSN }))
    expect(origin).toBe('https://o42.ingest.de.sentry.io')
    const csp = buildCsp({ nonce: 'n', supabaseUrl: undefined, dev: false, sentryOrigin: origin })
    expect(csp).toContain("connect-src 'self' https://o42.ingest.de.sentry.io")
  })
})

describe('scrubbing', () => {
  it('redacts the guest order token and auth codes; other params stay', () => {
    expect(redactUrl('https://club.example/order?token=secret&x=1')).toBe('https://club.example/order?token=%5Bredacted%5D&x=1')
    expect(redactUrl('/auth/confirm?code=abc&next=/dashboard')).toBe('/auth/confirm?code=%5Bredacted%5D&next=%2Fdashboard')
    expect(redactUrl('/results/123')).toBe('/results/123')
  })
  it('drops cookies, auth headers, query strings and the user; redacts breadcrumb URLs', () => {
    const e = scrubEvent({
      request: { url: '/order?token=t', query_string: 'token=t', cookies: { sb: 'x' }, headers: { Cookie: 'sb=x', Authorization: 'Bearer y', apikey: 'k', 'User-Agent': 'ua' } },
      breadcrumbs: [{ data: { url: 'https://club.example/order?token=t' } }],
      user: { email: 'a@b.c' },
    })
    expect(e.request).toEqual({ url: '/order?token=%5Bredacted%5D', headers: { 'User-Agent': 'ua' } })
    expect(e.breadcrumbs![0].data!.url).toBe('https://club.example/order?token=%5Bredacted%5D')
    expect(e.user).toBeUndefined()
  })
})
