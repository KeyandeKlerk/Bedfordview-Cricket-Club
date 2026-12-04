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

import { enrolFriendlyName, staleTotpFactors } from '../mfa'

describe('mfa re-enrolment', () => {
  const now = Date.parse('2026-12-02T12:00:00Z')
  it('stale_totp_factors_come_from_all_factors_including_unverified', () => {
    const all = [
      { id: 'old', factor_type: 'totp', status: 'unverified', created_at: '2026-12-02T11:00:00Z' },
      { id: 'fresh', factor_type: 'totp', status: 'unverified', created_at: '2026-12-02T11:59:00Z' },
      { id: 'ok', factor_type: 'totp', status: 'verified', created_at: '2026-12-01T00:00:00Z' },
      { id: 'phone', factor_type: 'phone', status: 'unverified', created_at: '2026-12-02T10:00:00Z' },
    ]
    expect(staleTotpFactors(all, now).map((f) => f.id)).toEqual(['old'])
  })
  it('each_enrolment_gets_a_unique_friendly_name', () => {
    expect(enrolFriendlyName(now)).not.toBe(enrolFriendlyName(now + 1))
    expect(enrolFriendlyName(now)).not.toBe('')
  })
})

import { mfaPathAfterLogin, needsMfaAfterLogin } from '../mfa'

describe('needsMfaAfterLogin', () => {
  const pending = { currentLevel: 'aal1', nextLevel: 'aal2' }
  it('admin_or_shop_with_unused_verified_factor_goes_to_code_screen', () => {
    expect(needsMfaAfterLogin(pending, ['admin'])).toBe(true)
    expect(needsMfaAfterLogin(pending, ['shop', 'coach'])).toBe(true)
  })
  it('no_factor_or_already_aal2_goes_straight_on', () => {
    expect(needsMfaAfterLogin({ currentLevel: 'aal1', nextLevel: 'aal1' }, ['admin'])).toBe(false)
    expect(needsMfaAfterLogin({ currentLevel: 'aal2', nextLevel: 'aal2' }, ['admin'])).toBe(false)
  })
  it('a_factor_left_on_a_user_without_admin_or_shop_never_blocks_login', () => {
    // /admin/mfa 404s for them, so login must not send them there.
    expect(needsMfaAfterLogin(pending, [])).toBe(false)
    expect(needsMfaAfterLogin(pending, ['coach', 'scorer'])).toBe(false)
  })
  it('carries_only_an_explicit_next', () => {
    expect(mfaPathAfterLogin(null)).toBe('/admin/mfa')
    expect(mfaPathAfterLogin('/admin/orders?x=1')).toBe('/admin/mfa?next=%2Fadmin%2Forders%3Fx%3D1')
  })
})
