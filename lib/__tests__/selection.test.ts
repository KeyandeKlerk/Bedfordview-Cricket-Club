import { describe, expect, it } from 'vitest'
import { buildPicks, eligibleForCategory, missingOverrides, needsMembershipOverride, type PickCandidate } from '../selection'

const p = (id: string, o: Partial<PickCandidate> = {}): PickCandidate =>
  ({ id, is_junior: false, selected: true, position: null, is_member: true, override_reason: null, ...o })

describe('selection helpers', () => {
  it('filters the pool by competition category', () => {
    expect(eligibleForCategory({ is_junior: false }, 'senior')).toBe(true)
    expect(eligibleForCategory({ is_junior: true }, 'senior')).toBe(false)
    expect(eligibleForCategory({ is_junior: true }, 'junior')).toBe(true)
    expect(eligibleForCategory({ is_junior: false }, 'junior')).toBe(false)
  })

  it('needs an override only when required, no membership and no reason', () => {
    expect(needsMembershipOverride(false, { is_member: false, override_reason: null })).toBe(false)
    expect(needsMembershipOverride(true, { is_member: true, override_reason: null })).toBe(false)
    expect(needsMembershipOverride(true, { is_member: false, override_reason: '  ' })).toBe(true)
    expect(needsMembershipOverride(true, { is_member: false, override_reason: 'Paid cash' })).toBe(false)
  })

  it('lists selected players missing an override', () => {
    const list = [p('a'), p('b', { is_member: false }), p('c', { is_member: false, selected: false }), p('d', { is_member: false, override_reason: 'x' })]
    expect(missingOverrides(true, list)).toEqual(['b'])
    expect(missingOverrides(false, list)).toEqual([])
  })

  it('builds picks ordered and renumbered with trimmed reasons', () => {
    const picks = buildPicks([p('x', { position: 5 }), p('y', { position: 2, override_reason: ' why ' }), p('z', { selected: false })])
    expect(picks).toEqual([
      { player_id: 'y', position: 1, role: 'player', override_reason: 'why' },
      { player_id: 'x', position: 2, role: 'player', override_reason: null },
    ])
  })
})
