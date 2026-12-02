import { describe, expect, it } from 'vitest'
import { mfaStep } from '../mfa'

describe('mfaStep', () => {
  it('done_when_aal2', () => {
    expect(mfaStep({ currentLevel: 'aal2' }, [])).toBe('done')
  })
  it('verify_when_verified_totp_factor', () => {
    expect(mfaStep({ currentLevel: 'aal1' }, [{ id: 'f', status: 'verified' }])).toBe('verify')
  })
  it('enrol_when_only_unverified_or_none', () => {
    expect(mfaStep({ currentLevel: 'aal1' }, [])).toBe('enrol')
    expect(mfaStep({ currentLevel: 'aal1' }, [{ id: 'f', status: 'unverified' }])).toBe('enrol')
  })
})

import { canUseMfaScreen, isStaleFactor } from '../mfa'

describe('mfa gating and cleanup', () => {
  it('only_admin_or_shop_may_use_screen', () => {
    expect(canUseMfaScreen(['admin'])).toBe(true)
    expect(canUseMfaScreen(['coach', 'shop'])).toBe(true)
    expect(canUseMfaScreen(['coach', 'scorer'])).toBe(false)
    expect(canUseMfaScreen([])).toBe(false)
  })
  it('stale_only_old_unverified', () => {
    const now = Date.parse('2026-12-02T12:00:00Z')
    expect(isStaleFactor({ status: 'unverified', created_at: '2026-12-02T11:00:00Z' }, now)).toBe(true)
    expect(isStaleFactor({ status: 'unverified', created_at: '2026-12-02T11:58:00Z' }, now)).toBe(false)
    expect(isStaleFactor({ status: 'verified', created_at: '2026-12-02T10:00:00Z' }, now)).toBe(false)
    expect(isStaleFactor({ status: 'unverified' }, now)).toBe(false)
  })
})
