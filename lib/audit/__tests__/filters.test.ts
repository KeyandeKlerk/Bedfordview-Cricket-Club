import { describe, expect, it } from 'vitest'
import { dateBounds, resolveActor } from '../filters'

describe('dateBounds', () => {
  it('returns nothing for blanks', () => expect(dateBounds('', '')).toEqual({}))
  it('from is start of day, to is end of the same day (inclusive)', () => {
    const b = dateBounds('2026-03-05', '2026-03-05')
    expect(new Date(b.from_ts!).getTime()).toBe(new Date(2026, 2, 5, 0, 0, 0, 0).getTime())
    expect(new Date(b.to_ts!).getTime()).toBe(new Date(2026, 2, 5, 23, 59, 59, 999).getTime())
  })
  it('ignores malformed dates', () => expect(dateBounds('nope', '')).toEqual({ from_ts: undefined }))
})

describe('resolveActor', () => {
  const accts = [{ id: 'u1', email: 'Admin@Local.Test' }, { id: 'u2', email: null }]
  it('none for blank', () => expect(resolveActor('  ', accts)).toEqual({ kind: 'none' }))
  it('matches email case-insensitively', () => expect(resolveActor('admin@local.test', accts)).toEqual({ kind: 'found', id: 'u1' }))
  it('matches id', () => expect(resolveActor('U2', accts)).toEqual({ kind: 'found', id: 'u2' }))
  it('unknown otherwise', () => expect(resolveActor('x@y.z', accts)).toEqual({ kind: 'unknown' }))
})
