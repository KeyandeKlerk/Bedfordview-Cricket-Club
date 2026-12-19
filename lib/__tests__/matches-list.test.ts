import { describe, expect, it } from 'vitest'
import { dayText, defaultView, fixtureTitle, groupByMonth, liveScoreLine, matchOutcome, parseView, whenText } from '../matches-list'

const TZ = 'Africa/Johannesburg'

describe('matchOutcome', () => {
  it('won or lost from the winning side, whichever side the club was', () => {
    expect(matchOutcome({ result_type: 'win', winning_side: 'away', our_team_side: 'away' })).toEqual({ word: 'Won', tone: 'good' })
    expect(matchOutcome({ result_type: 'win', winning_side: 'home', our_team_side: 'away' })).toEqual({ word: 'Lost', tone: 'bad' })
  })
  it('names the other results, and has none before a result', () => {
    expect(matchOutcome({ result_type: 'tie', winning_side: null, our_team_side: 'home' })?.word).toBe('Tied')
    expect(matchOutcome({ result_type: 'no_result', winning_side: null, our_team_side: 'home' })?.word).toBe('No result')
    expect(matchOutcome({ result_type: 'abandoned', winning_side: null, our_team_side: 'home' })?.word).toBe('Abandoned')
    expect(matchOutcome({ result_type: null, winning_side: null, our_team_side: 'home' })).toBeNull()
  })
})

describe('fixtureTitle', () => {
  it('puts the home side first', () => {
    const opponent = { canonical_name: 'Kempton Park CC' }
    expect(fixtureTitle({ our_team_side: 'home', opponent }, 'BCC')).toBe('BCC v Kempton Park CC')
    expect(fixtureTitle({ our_team_side: 'away', opponent }, 'BCC')).toBe('Kempton Park CC v BCC')
  })
})

describe('dates in the club timezone', () => {
  it('formats a day and time', () => {
    expect(whenText('2026-12-24T05:47:00Z', TZ)).toBe('Thu 24 Dec, 07:47')
    expect(dayText('2026-11-22T22:30:00Z', TZ)).toBe('Mon 23 Nov')
    expect(whenText('2026-12-24T05:47:00Z', 'Not/AZone')).toBe('Thu 24 Dec, 05:47')
  })
  it('groups by month in order', () => {
    const g = groupByMonth([{ match_date: '2026-12-24T08:00:00Z' }, { match_date: '2026-12-02T08:00:00Z' }, { match_date: '2026-11-30T23:30:00Z' }], TZ)
    expect(g.map((x) => [x.month, x.matches.length])).toEqual([['December 2026', 3]])
    expect(groupByMonth([{ match_date: '2026-11-29T08:00:00Z' }], TZ)[0]!.month).toBe('November 2026')
  })
})

describe('defaultView', () => {
  const now = new Date('2026-12-19T10:00:00Z')
  it('upcoming when a fixture is within a week, else results', () => {
    expect(defaultView([{ match_date: '2026-12-24T08:00:00Z' }], 10, now)).toBe('upcoming')
    expect(defaultView([{ match_date: '2027-01-24T08:00:00Z' }], 10, now)).toBe('results')
    expect(defaultView([], 0, now)).toBe('upcoming')
  })
  it('parses only known views', () => {
    expect(parseView('results')).toBe('results')
    expect(parseView('live')).toBeNull()
  })
})

describe('liveScoreLine', () => {
  const m = { our_team_side: 'away' as const, opponent: { canonical_name: 'Kempton Park CC' }, overs_per_innings: 20 }
  const inn = (id: string, side: 'home' | 'away', status: string, runs: number, wkts: number, balls: number) =>
    ({ innings_id: id, batting_side: side, status, total_runs: runs, wickets: wkts, legal_balls: balls })
  it('names the side batting, with B1: home is the opponent here', () => {
    expect(liveScoreLine(m, [inn('i1', 'home', 'in_progress', 87, 3, 76)], [], 'BCC')).toBe('Kempton Park CC 87/3 (12.4 ov)')
  })
  it('adds the chase in the second innings', () => {
    const states = [inn('i1', 'home', 'completed', 150, 8, 120), inn('i2', 'away', 'in_progress', 106, 2, 76)]
    expect(liveScoreLine(m, states, [{ id: 'i2', target: 151 }], 'BCC')).toBe('BCC 106/2 (12.4 ov) · need 45 from 44 balls')
  })
  it('the innings break shows the last innings; nothing before a ball', () => {
    expect(liveScoreLine(m, [inn('i1', 'home', 'completed', 150, 8, 120)], [], 'BCC')).toBe('Kempton Park CC 150/8 (20.0 ov)')
    expect(liveScoreLine(m, [], [], 'BCC')).toBeNull()
  })
})
