import { describe, expect, it } from 'vitest'
import { buildCsp, cspHeaderName, newNonce } from '../csp'

const directive = (csp: string, name: string) => csp.split('; ').find(d => d.startsWith(name + ' '))

describe('buildCsp', () => {
  it('nonce + strict-dynamic for scripts; no unsafe-inline/eval in production', () => {
    const csp = buildCsp({ nonce: 'abc', supabaseUrl: 'https://proj.supabase.co', dev: false })
    expect(directive(csp, 'script-src')).toBe("script-src 'self' 'nonce-abc' 'strict-dynamic'")
    expect(csp).toContain('upgrade-insecure-requests')
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self' https://proj.supabase.co wss://proj.supabase.co")
    expect(directive(csp, 'frame-ancestors')).toBe("frame-ancestors 'none'")
    expect(directive(csp, 'object-src')).toBe("object-src 'none'")
  })

  it('local Supabase over http uses ws for Realtime; dev allows eval and HMR, no upgrade', () => {
    const csp = buildCsp({ nonce: 'n', supabaseUrl: 'http://127.0.0.1:54321', dev: true })
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self' http://127.0.0.1:54321 ws://127.0.0.1:54321 ws:")
    expect(directive(csp, 'script-src')).toContain("'unsafe-eval'")
    expect(csp).not.toContain('upgrade-insecure-requests')
  })

  it('a missing or malformed Supabase URL does not widen the policy', () => {
    for (const supabaseUrl of [undefined, 'not a url']) {
      expect(directive(buildCsp({ nonce: 'n', supabaseUrl, dev: false }), 'connect-src')).toBe("connect-src 'self'")
    }
  })
})

describe('nonce and header', () => {
  it('nonces are fresh base64', () => {
    const a = newNonce(), b = newNonce()
    expect(a).not.toBe(b)
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/)
  })
  it('report-only only when asked', () => {
    expect(cspHeaderName({})).toBe('Content-Security-Policy')
    expect(cspHeaderName({ CSP_REPORT_ONLY: '1' })).toBe('Content-Security-Policy-Report-Only')
  })
})
