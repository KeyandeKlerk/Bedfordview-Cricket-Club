import { describe, expect, it } from 'vitest'
import { ageCutoff, ageGroupFor, ageGroupRank, DEFAULT_AGE_BANDS as B, isOverAge, validateBands } from '../age-groups'

// Same cases as supabase/tests/database/310_age_groups_safeguarding.test.sql.
describe('ageGroupFor', () => {
  it.each([
    ['2014-09-02', '2023-09-01', 'U9'],
    ['2014-09-01', '2023-09-01', 'U11'],
    ['2004-09-01', '2023-09-01', 'Senior'],
    ['2004-09-02', '2023-09-01', 'U19'],
    ['2030-01-01', '2023-09-01', 'U9'],
    ['2008-02-29', '2023-09-01', 'U17'],
  ])('%s on %s is %s', (dob, cutoff, want) => expect(ageGroupFor(dob, cutoff, B)).toBe(want))
  it('has no group without a DOB', () => expect(ageGroupFor(null, '2023-09-01', B)).toBeNull())
})

describe('ageGroupRank / ageCutoff / isOverAge', () => {
  it('ranks', () => {
    expect(ageGroupRank('U13', B)).toBe(2)
    expect(ageGroupRank('Senior', B)).toBe(6)
    expect(ageGroupRank('U99', B)).toBeNull()
  })
  it('cutoff is the latest month/day on or before the season start', () => {
    expect(ageCutoff('2026-10-01', 9, 1)).toBe('2026-09-01')
    expect(ageCutoff('2026-08-15', 9, 1)).toBe('2025-09-01')
    expect(ageCutoff('2026-10-01', 1, 1)).toBe('2026-01-01')
  })
  it('over-age only when strictly older than the competition group', () => {
    expect(isOverAge(3, 'U13', B)).toBe(true)
    expect(isOverAge(2, 'U13', B)).toBe(false)
    expect(isOverAge(1, 'U13', B)).toBe(false)
    expect(isOverAge(null, 'U13', B)).toBe(false)
    expect(isOverAge(6, null, B)).toBe(false)
  })
})

describe('validateBands', () => {
  it('accepts the default set', () => expect(validateBands(B)).toBeNull())
  it('rejects unordered, duplicate, reserved and out of range', () => {
    expect(validateBands([{ label: 'U13', under: 13 }, { label: 'U11', under: 11 }])).not.toBeNull()
    expect(validateBands([{ label: 'U9', under: 9 }, { label: 'u9', under: 10 }])).not.toBeNull()
    expect(validateBands([{ label: 'Senior', under: 13 }])).not.toBeNull()
    expect(validateBands([{ label: 'U1', under: 1 }])).not.toBeNull()
    expect(validateBands([])).not.toBeNull()
  })
})
