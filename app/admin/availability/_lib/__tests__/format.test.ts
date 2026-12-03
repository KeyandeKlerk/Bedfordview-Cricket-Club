import { describe, it, expect } from 'vitest'
import { formatDateRange, isOpen, toDatetimeLocal } from '../format'

describe('availability format helpers', () => {
  it('collapses the month when the window stays inside one month', () => {
    expect(formatDateRange('2026-04-12T00:00:00', '2026-04-13T00:00:00')).toMatch(/^12–13 /)
  })

  it('shows both months when the window spans two', () => {
    expect(formatDateRange('2026-04-30T00:00:00', '2026-05-01T00:00:00')).toContain(' – ')
  })

  it('reports whether a deadline is still in the future', () => {
    expect(isOpen(new Date(Date.now() + 60_000).toISOString())).toBe(true)
    expect(isOpen(new Date(Date.now() - 60_000).toISOString())).toBe(false)
  })

  it('converts an ISO instant to a datetime-local value', () => {
    expect(toDatetimeLocal('2026-04-12T10:30:00')).toBe('2026-04-12T10:30')
  })
})
