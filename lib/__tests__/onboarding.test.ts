import { describe, it, expect } from 'vitest'
import { getSetupSteps, isOnboarded, type SetupCheckData } from '../onboarding'

const admin = { logoSet: false, contactSet: false, staffGrants: 0, shopOn: true, bankSet: false }
const base: SetupCheckData = { playerCount: 0, seasonCount: 0, teamCount: 0, competitionCount: 0, opponentCount: 0, matchCount: 0, windowCount: 0, admin }
const keys = (d: SetupCheckData, v?: { admin: boolean; coach: boolean }) => getSetupSteps(d, v).map(s => s.key)

describe('getSetupSteps (P3-6)', () => {
  it('admins see every step, admin steps first', () => {
    expect(keys(base)).toEqual(['branding', 'contact', 'staff', 'bank', 'season', 'team', 'competition', 'opponent', 'players', 'fixture', 'availability'])
  })

  it('a club without matches is not asked for seasons, players or fixtures', () => {
    expect(keys({ ...base, matchesOn: false, scoringOn: false, teamManagementOn: false })).toEqual(['branding', 'contact', 'staff', 'bank'])
    expect(getSetupSteps({ ...base, matchesOn: false }).find(s => s.key === 'staff')!.label).toBe('Invite your helpers')
  })

  it('bank details only when the shop is on', () => {
    expect(keys({ ...base, admin: { ...admin, shopOn: false } })).not.toContain('bank')
  })

  it('coaches see only the steps they can act on', () => {
    expect(keys({ ...base, admin: undefined }, { admin: false, coach: true })).toEqual(['players', 'fixture', 'availability'])
  })

  it('done flags follow real state', () => {
    const steps = getSetupSteps({
      playerCount: 11, seasonCount: 1, teamCount: 1, competitionCount: 1, opponentCount: 1, matchCount: 1, windowCount: 0,
      admin: { logoSet: true, contactSet: true, staffGrants: 1, shopOn: true, bankSet: true },
    })
    expect(steps.filter(s => !s.done).map(s => s.key)).toEqual(['availability'])
    expect(getSetupSteps({ ...base, playerCount: 10 }).find(s => s.key === 'players')!.done).toBe(false)
    expect(getSetupSteps({ ...base, competitionCount: 1 }).find(s => s.key === 'competition')!.done).toBe(true)
  })

  it('a club that only plays friendlies can finish without a competition', () => {
    const done = (d: Partial<SetupCheckData>, k: string) => getSetupSteps({ ...base, ...d }).find(x => x.key === k)!.done
    expect(done({ matchCount: 1 }, 'competition')).toBe(true)
    expect(done({}, 'competition')).toBe(false)
    expect(done({ teamCount: 1 }, 'team')).toBe(true)
    expect(done({}, 'team')).toBe(false)
  })

  it('safeguarding step only with juniors on, done when nobody is missing or expired', () => {
    expect(keys(base)).not.toContain('safeguarding')
    const on = { ...base, admin: { ...admin, juniorsOn: true, safeguardingOk: false } }
    expect(keys(on)).toContain('safeguarding')
    expect(getSetupSteps(on).find(s => s.key === 'safeguarding')!.done).toBe(false)
    expect(getSetupSteps({ ...base, admin: { ...admin, juniorsOn: true, safeguardingOk: true } }).find(s => s.key === 'safeguarding')!.done).toBe(true)
    expect(keys(on, { admin: false, coach: true })).not.toContain('safeguarding')
  })

  it('isOnboarded when every visible step is done', () => {
    expect(isOnboarded(getSetupSteps(base))).toBe(false)
    expect(isOnboarded(getSetupSteps({
      playerCount: 11, seasonCount: 1, teamCount: 1, competitionCount: 1, opponentCount: 1, matchCount: 1, windowCount: 1,
      admin: { logoSet: true, contactSet: true, staffGrants: 2, shopOn: false, bankSet: false },
    }))).toBe(true)
  })
})

it('a club without team management is not asked to open an availability window', () => {
  const data = { playerCount: 11, seasonCount: 1, teamCount: 1, competitionCount: 1, opponentCount: 1, matchCount: 1, windowCount: 0 }
  const keys = (teamManagementOn?: boolean) => getSetupSteps({ ...data, teamManagementOn }).map(s => s.key)
  expect(keys(true)).toContain('availability')
  expect(keys(undefined)).toContain('availability')
  expect(keys(false)).not.toContain('availability')
})
