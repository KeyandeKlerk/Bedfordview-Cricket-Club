import { describe, expect, it } from 'vitest'
import { notificationIcon, notificationLink } from '../notifications'

// Same cases as supabase/tests/database/190_email_outbox.test.sql (private.notification_path), which falls back
// to /notifications where this returns null.
describe('notificationLink', () => {
  it.each([
    ['availability_window', { window_id: 'w1' }, '/availability/w1'],
    ['availability_reminder', { window_id: 'w1' }, '/availability/w1'],
    ['selection_announced', { match_id: 'm1' }, '/selection/m1'],
    ['selection_removed', { match_id: 'm1' }, '/selection/m1'],
    ['match_completed', { match_id: 'm1' }, '/matches/m1'],
    ['order_paid', { order_id: 'o1' }, '/club/shop/order/o1'],
    ['membership_expiring', {}, '/club/membership'],
    ['membership_expired', { player_id: 'p1' }, '/club/membership?for=p1'],
    ['claim_reviewed', { claim_id: 'c1' }, '/dashboard'],
    ['availability_window', {}, null],
    ['something_else', { match_id: 'm1' }, null],
  ])('%s %j → %s', (type, data, want) => {
    expect(notificationLink(type, data)).toBe(want)
  })

  it('ignores non-string ids', () => {
    expect(notificationLink('order_paid', { order_id: 5 })).toBeNull()
    expect(notificationLink('order_paid', null)).toBeNull()
  })
})

describe('notificationIcon', () => {
  it('picks the most specific prefix', () => {
    expect(notificationIcon('availability_reminder')).toBe('⏰')
    expect(notificationIcon('availability_window')).toBe('📅')
    expect(notificationIcon('selection_removed')).toBe('🚫')
    expect(notificationIcon('selection_announced')).toBe('🏏')
    expect(notificationIcon('unknown')).toBe('🔔')
  })
})

describe('safeguarding notification links (P4-15)', () => {
  it('sends a person to their own standing and admins to the register', () => {
    expect(notificationLink('safeguarding_expiring', { check_id: 'c1' })).toBe('/dashboard/safeguarding')
    expect(notificationLink('safeguarding_admin', { check_id: 'c1' })).toBe('/admin/safeguarding')
  })
})
