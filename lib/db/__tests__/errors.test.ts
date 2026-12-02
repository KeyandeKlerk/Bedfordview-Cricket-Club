import { describe, it, expect } from 'vitest'
import { toDbError, userMessage, isDbError, DB_ERROR_CODES } from '../errors'

describe('db errors', () => {
  it('every_code_has_message', () => {
    expect(DB_ERROR_CODES.filter((c) => c !== 'UNKNOWN')).toHaveLength(19)
    for (const c of DB_ERROR_CODES) {
      expect(userMessage(c).length).toBeGreaterThan(0)
      expect(userMessage(c)).not.toBe(c)
    }
  })
  it('parses_p0001', () => {
    const e = toDbError({ code: 'P0001', message: 'CLUB_SUSPENDED', details: 'x' })
    expect(e.code).toBe('CLUB_SUSPENDED')
    expect(e.detail).toBe('x')
    expect(isDbError(e, 'CLUB_SUSPENDED')).toBe(true)
    expect(isDbError(e, 'FORBIDDEN')).toBe(false)
  })
  it('maps_42501_to_forbidden', () => {
    expect(toDbError({ code: '42501', message: 'permission denied' }).code).toBe('FORBIDDEN')
  })
  it('unknown_maps_to_unknown_code', () => {
    const e = toDbError(new Error('boom'))
    expect(e.code).toBe('UNKNOWN')
    expect(userMessage(e.code)).toMatch(/went wrong/i)
  })
})
