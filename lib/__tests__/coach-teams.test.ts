import { describe, expect, it } from 'vitest'
import { coachesTeam, hasNoTeam, ownTeams, ownsRequest, seesRequest } from '../coach-teams'

const free = { coachedTeamIds: null }
const coach = { coachedTeamIds: ['a', 'b'] }
const none = { coachedTeamIds: [] }

describe('coach teams', () => {
  it('limits nothing when the club has no limit', () => {
    expect(coachesTeam(free, 'x')).toBe(true)
    expect(ownsRequest(free, null)).toBe(true)
    expect(ownsRequest(free, [])).toBe(true)
    expect(seesRequest(free, ['x'])).toBe(true)
    expect(hasNoTeam(free)).toBe(false)
  })
  it('keeps a coach to their teams', () => {
    expect(ownTeams(coach, [{ id: 'a' }, { id: 'x' }])).toEqual([{ id: 'a' }])
    expect(ownsRequest(coach, ['a', 'b'])).toBe(true)
    expect(ownsRequest(coach, ['a', 'x'])).toBe(false)
    expect(ownsRequest(coach, null)).toBe(false)
    expect(ownsRequest(coach, [])).toBe(false)
  })
  it('lists requests to everyone and to a shared team', () => {
    expect(seesRequest(coach, null)).toBe(true)
    expect(seesRequest(coach, ['a', 'x'])).toBe(true)
    expect(seesRequest(coach, ['x'])).toBe(false)
  })
  it('knows a coach without a team', () => {
    expect(hasNoTeam(none)).toBe(true)
    expect(coachesTeam(none, 'a')).toBe(false)
  })
})
