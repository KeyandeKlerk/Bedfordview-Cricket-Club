import { describe, expect, it } from 'vitest'
import { updatedAgo } from '../updated-ago'

const at = new Date('2026-12-19T10:00:00Z')
const later = (s: number) => new Date(at.getTime() + s * 1000)

describe('updatedAgo', () => {
  it('says a few seconds for a recent fetch, never a negative time', () => {
    expect(updatedAgo(at, later(0))).toBe('Updated a few seconds ago')
    expect(updatedAgo(at, later(44))).toBe('Updated a few seconds ago')
    expect(updatedAgo(at, later(-5))).toBe('Updated a few seconds ago')
  })
  it('counts minutes, then hours', () => {
    expect(updatedAgo(at, later(60))).toBe('Updated 1 minute ago')
    expect(updatedAgo(at, later(150))).toBe('Updated 3 minutes ago')
    expect(updatedAgo(at, later(3600))).toBe('Updated 1 hour ago')
    expect(updatedAgo(at, later(3 * 3600))).toBe('Updated 3 hours ago')
  })
})
