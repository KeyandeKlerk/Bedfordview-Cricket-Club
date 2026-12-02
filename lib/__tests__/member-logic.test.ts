import { describe, it, expect } from 'vitest'
import { selectBanner, clubStatusFrom } from '../club-status'
import { profileCardState, isAwaitingApproval, isAdultDob } from '../profile-state'

describe('selectBanner', () => {
  const past = { billing_status: 'past_due', grace_ends_at: '2026-12-20T00:00:00Z' }
  const susp = { billing_status: 'suspended', grace_ends_at: null }
  it('hides for anon and when active', () => {
    expect(selectBanner({ signedIn: false, isAdmin: true }, susp)).toBeNull()
    expect(selectBanner({ signedIn: true, isAdmin: true }, { billing_status: 'active', grace_ends_at: null })).toBeNull()
    expect(selectBanner({ signedIn: true, isAdmin: true }, null)).toBeNull()
  })
  it('past_due is admin only and names the date', () => {
    expect(selectBanner({ signedIn: true, isAdmin: false }, past)).toBeNull()
    const b = selectBanner({ signedIn: true, isAdmin: true }, past)
    expect(b?.kind).toBe('past_due')
    expect(b?.message).toContain('Payment overdue')
    expect(b?.message).toContain('20 December 2026')
  })
  it('suspended shows to every signed-in user', () => {
    expect(selectBanner({ signedIn: true, isAdmin: false }, susp)).toEqual({ kind: 'suspended', message: 'This club is read-only' })
  })
})

describe('profileCardState', () => {
  it('create when unlinked and no pending claim', () => {
    expect(profileCardState({ playerId: null, playerActive: null, hasPendingClaim: false })).toBe('create')
  })
  it('hidden when a claim is pending', () => {
    expect(profileCardState({ playerId: null, playerActive: null, hasPendingClaim: true })).toBe('none')
  })
  it('awaiting approval while own player is inactive; none once active', () => {
    expect(profileCardState({ playerId: 'p', playerActive: false, hasPendingClaim: false })).toBe('awaiting_approval')
    expect(profileCardState({ playerId: 'p', playerActive: true, hasPendingClaim: false })).toBe('none')
  })
  it('dependant awaiting approval', () => {
    expect(isAwaitingApproval({ is_active: false, archived_at: null })).toBe(true)
    expect(isAwaitingApproval({ is_active: true, archived_at: null })).toBe(false)
    expect(isAwaitingApproval({ is_active: false, archived_at: '2026-01-01' })).toBe(false)
  })
})

describe('isAdultDob', () => {
  const today = new Date('2026-12-02T10:00:00Z')
  it('accepts 18th birthday today and earlier', () => {
    expect(isAdultDob('2008-12-02', today)).toBe(true)
    expect(isAdultDob('1990-01-01', today)).toBe(true)
  })
  it('rejects under 18 and garbage', () => {
    expect(isAdultDob('2008-12-03', today)).toBe(false)
    expect(isAdultDob('', today)).toBe(false)
  })
})

describe('clubStatusFrom', () => {
  it('anon or missing entitlements -> ok', () => {
    expect(clubStatusFrom(false, { billing_status: 'suspended', grace_ends_at: null }).state).toBe('ok')
    expect(clubStatusFrom(true, null).readOnly).toBe(false)
  })
  it('suspended is read-only; past_due is not', () => {
    expect(clubStatusFrom(true, { billing_status: 'suspended', grace_ends_at: null })).toEqual({ state: 'suspended', graceEndsAt: null, readOnly: true })
    const p = clubStatusFrom(true, { billing_status: 'past_due', grace_ends_at: '2026-12-20T00:00:00Z' })
    expect(p).toEqual({ state: 'past_due', graceEndsAt: '2026-12-20T00:00:00Z', readOnly: false })
    expect(clubStatusFrom(true, { billing_status: 'active', grace_ends_at: null }).state).toBe('ok')
  })
})
