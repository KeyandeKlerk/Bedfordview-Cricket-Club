import { describe, expect, it } from 'vitest'
import { generateMatchReport, type InningsSummary, type MatchSummary } from '../reportGenerator'

const inn = (over: Partial<InningsSummary>): InningsSummary => ({
  battingSide: 'home', battingTeamName: 'X', total: 100, wickets: 5, overs: '20.0',
  topBatters: [], topBowlers: [], extras: 0, fifties: 0, hundreds: 0, ...over,
})

const base: MatchSummary = {
  matchDate: '2026-12-01', ground: null, competition: null, opponentName: 'Rovers', ourTeamSide: 'home',
  resultText: 'Club won by 10 runs', clubName: 'Test CC', clubShortName: 'TCC', innings: [],
}

describe('generateMatchReport labels', () => {
  const first = inn({
    battingSide: 'home', total: 150, wickets: 6,
    topBatters: [{ name: 'Ann Opener', runs: 62, balls: 40, fours: 6, sixes: 1, isOut: false }],
    // first-innings bowlers belong to the OPPOSITION (Rovers bowled while TCC batted)
    topBowlers: [{ name: 'Rob Rover', overs: '4.0', wickets: 2, runs: 30 }],
  })
  const reply = inn({
    battingSide: 'away', total: 140, wickets: 9,
    topBatters: [{ name: 'Sam Chaser', runs: 41, balls: 30, fours: 4, sixes: 0, isOut: true }],
    // second-innings bowlers are TCC's
    topBowlers: [{ name: 'Tom Bowler', overs: '4.0', wickets: 3, runs: 18 }],
  })

  it('attributes the chase score to the second batting side and its bowlers to the first', () => {
    const text = generateMatchReport({ ...base, innings: [first, reply] })
    expect(text).toContain('Rovers replied with 140/9')
    expect(text).toContain('TCC were well served with the ball by Tom Bowler (3/18 off 4.0)')
    expect(text).not.toContain('Rob Rover')
  })

  it('does not repeat the second innings total as a second batting paragraph', () => {
    const text = generateMatchReport({ ...base, innings: [first, reply] })
    expect(text.match(/140\/9/g)).toHaveLength(1)
    expect(text).toContain('With the bat for Rovers, Sam Chaser 41(30)')
  })

  it('labels are swapped correctly when the opposition bats first', () => {
    const text = generateMatchReport({
      ...base,
      innings: [{ ...first, battingSide: 'away' }, { ...reply, battingSide: 'home' }],
    })
    expect(text).toContain('Rovers posted 150/6')
    expect(text).toContain('TCC replied with 140/9')
    expect(text).toContain('Rovers were well served with the ball by Tom Bowler')
  })

  it('pluralises centuries and half-centuries correctly', () => {
    const one = generateMatchReport({ ...base, innings: [inn({ hundreds: 1 })] })
    expect(one).toContain('1 century was recorded')
    const two = generateMatchReport({ ...base, innings: [inn({ hundreds: 2 })] })
    expect(two).toContain('2 centuries were recorded')
    expect(generateMatchReport({ ...base, innings: [inn({ fifties: 3 })] })).toContain('3 half-centuries were scored')
    expect(generateMatchReport({ ...base, innings: [inn({ fifties: 1 })] })).toContain('1 half-century was scored')
  })
})
