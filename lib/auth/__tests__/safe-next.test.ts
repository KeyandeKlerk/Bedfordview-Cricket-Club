import { describe, expect, it } from 'vitest'
import { safeNext } from '../safe-next'

const origin = 'https://club.example'

describe('safeNext', () => {
  it('rejects_protocol_relative', () => {
    expect(safeNext('//evil.com', origin)).toBe('/dashboard')
  })
  it('rejects_backslash', () => {
    expect(safeNext('/\\evil.com', origin)).toBe('/dashboard')
  })
  it('rejects_tab_newline', () => {
    expect(safeNext('/\t/evil.com', origin)).toBe('/dashboard')
    expect(safeNext('/\n/evil.com', origin)).toBe('/dashboard')
    expect(safeNext('/%09/evil.com', origin)).toBe('/dashboard')
    expect(safeNext('/%5Cevil.com', origin)).toBe('/dashboard')
  })
  it('rejects_absolute_and_other_schemes', () => {
    expect(safeNext('https://evil.com/x', origin)).toBe('/dashboard')
    expect(safeNext('javascript:alert(1)', origin)).toBe('/dashboard')
    expect(safeNext('admin', origin)).toBe('/dashboard')
  })
  it('keeps_path_and_query', () => {
    expect(safeNext('/admin?x=1', origin)).toBe('/admin?x=1')
    expect(safeNext('/a/b?x=1#h', origin)).toBe('/a/b?x=1#h')
  })
  it('default_dashboard', () => {
    expect(safeNext(null, origin)).toBe('/dashboard')
    expect(safeNext('', origin)).toBe('/dashboard')
  })
})
