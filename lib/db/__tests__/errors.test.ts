import { describe, it, expect } from 'vitest'
import { toDbError, userMessage, isDbError, DB_ERROR_CODES, unwrap, unwrapMaybe } from '../errors'

describe('db errors', () => {
  it('every_code_has_message', () => {
    expect(DB_ERROR_CODES.filter((c) => c !== 'UNKNOWN')).toHaveLength(21)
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
  it('parses_duplicate_name', () => {
    const e = toDbError({ code: 'P0001', message: 'DUPLICATE_NAME' })
    expect(e.code).toBe('DUPLICATE_NAME')
    expect(userMessage(e.code)).toBe('There is already a player with that name on this list.')
  })
  it('maps_42501_to_forbidden', () => {
    expect(toDbError({ code: '42501', message: 'permission denied' }).code).toBe('FORBIDDEN')
  })
  it('maps_23505_to_invalid_input_already_exists', () => {
    const e = toDbError({ code: '23505', message: 'duplicate key value' })
    expect(e.code).toBe('INVALID_INPUT')
    expect(e.detail).toMatch(/already exists/i)
  })
  it('maps_23503_to_in_use', () => {
    const e = toDbError({ code: '23503', message: 'violates foreign key constraint' })
    expect(e.code).toBe('IN_USE')
    expect(userMessage(e.code)).toBe("This item is still in use and can't be removed.")
  })
  it('unknown_maps_to_unknown_code', () => {
    const e = toDbError(new Error('boom'))
    expect(e.code).toBe('UNKNOWN')
    expect(userMessage(e.code)).toMatch(/went wrong/i)
  })
  it('pgrst116_zero_rows_is_not_found_multiple_is_unknown', () => {
    const msg = 'JSON object requested, multiple (or no) rows returned'
    expect(toDbError({ code: 'PGRST116', message: msg, details: 'The result contains 0 rows' }).code).toBe('NOT_FOUND')
    expect(toDbError({ code: 'PGRST116', message: msg, details: 'The result contains 3 rows' }).code).toBe('UNKNOWN')
  })
  it('23505_never_surfaces_raw_detail', () => {
    const e = toDbError({ code: '23505', message: 'duplicate key', details: 'Key (email)=(a@b.c) already exists.' })
    expect(e.code).toBe('INVALID_INPUT')
    expect(e.detail).toBe('already exists')
    expect(e.message).not.toContain('a@b.c')
  })
  it('unwrap_throws_on_error_and_unwrapMaybe_makes_null_explicit', () => {
    expect(() => unwrap({ data: null, error: { code: '42501', message: 'x' } })).toThrow()
    expect(unwrap({ data: [1], error: null })).toEqual([1])
    expect(unwrapMaybe({ data: null as { a: number } | null, error: null })).toBeNull()
    expect(() => unwrapMaybe({ data: null, error: { message: 'x' } })).toThrow()
  })
})
