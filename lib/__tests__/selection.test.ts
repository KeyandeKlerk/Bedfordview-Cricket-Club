import { describe, expect, it } from 'vitest'
import { buildPicks, comparePool, eligibleForCategory, picksJuniors, playsUp, missingOverrides, needsMembershipOverride, type PickCandidate } from '../selection'

const p = (id: string, o: Partial<PickCandidate> = {}): PickCandidate =>
  ({ id, is_junior: false, selected: true, position: null, is_member: true, override_reason: null, ...o })

describe('selection helpers', () => {
  it('juniors may play for a senior team; adults never for a junior team', () => {
    expect(eligibleForCategory({ is_junior: false }, 'senior')).toBe(true)
    expect(eligibleForCategory({ is_junior: true }, 'senior')).toBe(true)
    expect(eligibleForCategory({ is_junior: true }, 'junior')).toBe(true)
    expect(eligibleForCategory({ is_junior: false }, 'junior')).toBe(false)
  })

  it('a junior in a senior match is playing up', () => {
    expect(playsUp({ is_junior: true }, 'senior')).toBe(true)
    expect(playsUp({ is_junior: true }, 'junior')).toBe(false)
    expect(playsUp({ is_junior: false }, 'senior')).toBe(false)
  })

  it('a junior team, or a picked junior in any team, calls for the safeguarding warning', () => {
    expect(picksJuniors('junior', [])).toBe(true)
    expect(picksJuniors('senior', [{ is_junior: true, selected: false }])).toBe(false)
    expect(picksJuniors('senior', [{ is_junior: true, selected: true }])).toBe(true)
  })

  it('lists the squad first; inside each group picked, then available, then by name', () => {
    const q = (id: string, in_squad: boolean, selected: boolean, avail_status: string, last_name = id) => ({ id, in_squad, selected, avail_status, last_name })
    const list = [q('other-available', false, false, 'available'), q('b', true, false, 'available'), q('squad-no', true, false, 'unavailable'),
      q('other-picked', false, true, 'no_response'), q('a', true, false, 'available'), q('squad-picked', true, true, 'no_response')]
    expect(list.sort(comparePool).map(x => x.id)).toEqual(['squad-picked', 'a', 'b', 'squad-no', 'other-picked', 'other-available'])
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
