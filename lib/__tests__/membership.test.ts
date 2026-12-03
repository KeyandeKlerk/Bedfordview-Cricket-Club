import { describe, expect, it } from 'vitest'
import { canRenew, daysLeft, RENEW_WINDOW_DAYS } from '../membership'

const now = Date.parse('2026-12-01T10:00:00Z')
const inDays = (d: number) => new Date(now + d * 86_400_000).toISOString()

describe('membership renewal', () => {
  it('daysLeft rounds up and floors at zero', () => {
    expect(daysLeft(inDays(0.2), now)).toBe(1)
    expect(daysLeft(inDays(30), now)).toBe(30)
    expect(daysLeft(inDays(-1), now)).toBe(0)
    expect(daysLeft(null, now)).toBeNull()
  })
  it('offers renewal only for an active membership inside the window', () => {
    expect(canRenew({ status: 'active', valid_until: inDays(RENEW_WINDOW_DAYS) }, now)).toBe(true)
    expect(canRenew({ status: 'active', valid_until: inDays(RENEW_WINDOW_DAYS + 1) }, now)).toBe(false)
    expect(canRenew({ status: 'pending', valid_until: null }, now)).toBe(false)
    expect(canRenew(null, now)).toBe(false)
  })
})
