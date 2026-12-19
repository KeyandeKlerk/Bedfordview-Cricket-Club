import { describe, expect, it, vi } from 'vitest'
import { ageLimit, competitionLabel, inningsTeamName, matchLabel, sidesOursFirst } from '../match-label'
import { matchToEvent } from '@/lib/calendar/events'
import { matchMetadata } from '@/lib/share/metadata'

vi.mock('@/lib/supabase/server', () => ({ createAnonServerDb: () => ({}) }))
vi.mock('@/lib/db/club', () => ({ getClubSettings: async () => ({ short_name: 'BCC', name: 'Club', timezone: 'UTC' }) }))
vi.mock('@/lib/db/cricket', () => ({ getMatch: async () => friendly }))

const friendly = {
  id: 'm1', match_date: '2026-12-20T09:00:00Z', match_format: 't20', overs_per_innings: 20, status: 'upcoming', result_text: null,
  updated_at: '2026-12-01T00:00:00Z', opponent: { canonical_name: 'Wanderers' }, ground: null, competition: null,
  team: { name: 'U15 A', category: 'junior', age_group: 'U15' },
}

describe('a match without a competition', () => {
  it('is called a friendly', () => {
    expect(competitionLabel(friendly)).toBe('Friendly')
    expect(competitionLabel({ competition: { name: 'Premier League' } })).toBe('Premier League')
  })
  it('says which team is playing, once when the team is named after its competition', () => {
    expect(matchLabel(friendly)).toBe('U15 A · Friendly')
    expect(matchLabel({ team: { name: '2nd XI' }, competition: { name: 'Premier League' } })).toBe('2nd XI · Premier League')
    expect(matchLabel({ team: { name: 'Premier  league' }, competition: { name: 'Premier League ' } })).toBe('Premier League')
  })
  it('takes its age limit from the team; a competition with its own limit wins', () => {
    expect(ageLimit(friendly)).toBe('U15')
    expect(ageLimit({ ...friendly, competition: { age_group: 'U13' } })).toBe('U13')
    expect(ageLimit({ ...friendly, competition: { age_group: null } })).toBe('U15')
    expect(ageLimit({ team: { age_group: null }, competition: null })).toBeNull()
  })
  it('in the calendar: says friendly, and the team decides junior or senior', () => {
    const e = matchToEvent(friendly, { clubShortName: 'BCC', siteOrigin: 'https://x.test' })
    expect(e.description).toMatch(/^U15 A · Friendly/)
    expect(e.categories).toEqual(['Junior'])
  })
  it('in shared links', async () => {
    expect((await matchMetadata('m1', 'matches')).description).toMatch(/U15 A · Friendly\.$/)
  })
})

describe('inningsTeamName', () => {
  const opponent = { canonical_name: 'Kempton Park CC' }
  it('names the club for its own innings when it played away (B1)', () => {
    const away = { our_team_side: 'away', opponent }
    expect(inningsTeamName('away', away, 'BCC')).toBe('BCC')
    expect(inningsTeamName('home', away, 'BCC')).toBe('Kempton Park CC')
  })
  it('names the club for its own innings at home', () => {
    const home = { our_team_side: 'home', opponent }
    expect(inningsTeamName('home', home, 'BCC')).toBe('BCC')
    expect(inningsTeamName('away', home, 'BCC')).toBe('Kempton Park CC')
  })
  it('falls back when the opponent is unknown', () => {
    expect(inningsTeamName('home', { our_team_side: 'away', opponent: null }, 'BCC')).toBe('Opposition')
  })
})

describe('sidesOursFirst', () => {
  it('puts the club first when it is away (B9), and at home', () => {
    expect(sidesOursFirst('away')).toEqual(['away', 'home'])
    expect(sidesOursFirst('home')).toEqual(['home', 'away'])
  })
})
