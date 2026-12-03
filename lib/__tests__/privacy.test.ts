import { describe, expect, it } from 'vitest'
import { currentConsent, PRIVACY_NOTICE_VERSION, privacyNoticeDue } from '../privacy'

const row = (kind: string, version: string, given_at: string, withdrawn_at: string | null = null) =>
  ({ kind, version, given_at, withdrawn_at })

describe('consents', () => {
  it('current consent is the latest one not withdrawn', () => {
    const rows = [row('photo', 'a', '2026-01-01'), row('photo', 'b', '2026-02-01', '2026-03-01'), row('marketing', 'c', '2026-04-01')]
    expect(currentConsent(rows, 'photo')?.version).toBe('a')
    expect(currentConsent(rows, 'privacy_notice')).toBeNull()
  })
  it('privacy notice is due until the current version is accepted', () => {
    expect(privacyNoticeDue([])).toBe(true)
    expect(privacyNoticeDue([row('privacy_notice', 'old', '2026-01-01')])).toBe(true)
    expect(privacyNoticeDue([row('privacy_notice', PRIVACY_NOTICE_VERSION, '2026-01-01', '2026-02-01')])).toBe(true)
    expect(privacyNoticeDue([row('privacy_notice', PRIVACY_NOTICE_VERSION, '2026-01-01')])).toBe(false)
  })
})
