import { afterEach, describe, it, expect, vi } from 'vitest'
import { DbError } from '../errors'
import { conflictCurrentMax, getScorerSessionId, isUndoneBall } from '../scoring'

function fakeSessionStorage() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

afterEach(() => vi.unstubAllGlobals())

describe('scoring helpers', () => {
  it('session_id_is_stable_per_tab', () => {
    vi.stubGlobal('window', {})
    vi.stubGlobal('sessionStorage', fakeSessionStorage())
    const a = getScorerSessionId()
    expect(a).toMatch(/^[0-9a-f-]{36}$/)
    expect(getScorerSessionId()).toBe(a)
    expect(sessionStorage.getItem('scorer-session-id')).toBe(a)
  })

  it('session_id_throws_on_server', () => {
    expect(() => getScorerSessionId()).toThrow(/browser/)
  })

  it('parses_conflict_and_undone_details', () => {
    expect(conflictCurrentMax(new DbError('SEQUENCE_CONFLICT', 'Expected sequence 3; current max is 7.'))).toBe(7)
    expect(conflictCurrentMax(new DbError('SEQUENCE_CONFLICT', 'garbled'))).toBeNull()
    expect(conflictCurrentMax(new DbError('INVALID_BALL', 'current max is 7.'))).toBeNull()
    expect(isUndoneBall(new DbError('INVALID_BALL', 'UNDONE: gone'))).toBe(true)
    expect(isUndoneBall(new DbError('INVALID_BALL', 'all_out: x'))).toBe(false)
    expect(isUndoneBall(new Error('UNDONE'))).toBe(false)
  })
})
