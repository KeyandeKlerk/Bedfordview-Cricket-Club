import { describe, expect, it } from 'vitest'
import { isValidIsoDate, orderRangeBounds, validateExportRange } from '../commerce'

describe('orderRangeBounds', () => {
  it('treats a date-only `to` as inclusive end of day', () => {
    expect(orderRangeBounds({ from: '2026-12-01', to: '2026-12-02' })).toEqual({ from: '2026-12-01', to: '2026-12-03T00:00:00.000Z', toExclusive: true })
  })
  it('rolls over month and year ends', () => {
    expect(orderRangeBounds({ from: '2026-01-01', to: '2026-12-31' }).to).toBe('2027-01-01T00:00:00.000Z')
    expect(orderRangeBounds({ from: '2026-01-01', to: '2026-02-28' }).to).toBe('2026-03-01T00:00:00.000Z')
  })
  it('keeps a full timestamp as an inclusive bound', () => {
    expect(orderRangeBounds({ from: '2026-12-01', to: '2026-12-02T10:00:00Z' })).toEqual({ from: '2026-12-01', to: '2026-12-02T10:00:00Z', toExclusive: false })
  })
})

describe('validateExportRange', () => {
  it('accepts real dates in order', () => {
    expect(validateExportRange('2026-01-01', '2026-12-31')).toBeNull()
    expect(validateExportRange('2028-02-29', '2028-02-29')).toBeNull()
  })
  it('rejects calendar-invalid dates', () => {
    expect(isValidIsoDate('2026-02-31')).toBe(false)
    expect(isValidIsoDate('2026-13-45')).toBe(false)
    expect(isValidIsoDate('2026-1-1')).toBe(false)
    expect(validateExportRange('2026-02-31', '2026-03-01')).not.toBeNull()
    expect(validateExportRange('2026-01-01', '2026-13-45')).not.toBeNull()
  })
  it('rejects from after to', () => {
    expect(validateExportRange('2026-12-02', '2026-12-01')).not.toBeNull()
  })
})
