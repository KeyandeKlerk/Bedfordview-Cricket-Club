import { describe, expect, it } from 'vitest'
import { bestBowling, extrasText, provisionalResult, topScore } from '../inningsSummary'
import type { BatterStats, BowlerStats, InningsState } from '../types'

const bat = (id: string, runs: number, balls: number, isOut = true) => ({ matchPlayerId: id, runs, balls, isOut }) as BatterStats
const bowl = (id: string, wickets: number, runs: number, legalBalls = 6) => ({ matchPlayerId: id, wickets, runs, legalBalls }) as BowlerStats
const state = (batters: BatterStats[], bowlers: BowlerStats[]) => ({
  batterStats: Object.fromEntries(batters.map(b => [b.matchPlayerId, b])),
  bowlerStats: Object.fromEntries(bowlers.map(b => [b.matchPlayerId, b])),
}) as unknown as InningsState
const name = (id: string) => id.toUpperCase()

describe('innings summary', () => {
  it('top score marks not out and prefers fewer balls', () => {
    expect(topScore(state([bat('a', 44, 41), bat('b', 44, 39, false), bat('c', 12, 10)], []), name)).toBe('B 44* (39)')
    expect(topScore(state([], []), name)).toBeNull()
  })

  it('best bowling: most wickets then fewest runs', () => {
    expect(bestBowling(state([], [bowl('x', 3, 38), bowl('y', 3, 30), bowl('z', 1, 5)]), name)).toBe('Y 3-30')
    expect(bestBowling(state([], []), name)).toBeNull()
  })

  it('extras text lists only the kinds given', () => {
    expect(extrasText({ wide: 8, no_ball: 3, bye: 0, leg_bye: 3, penalty: 0, total: 14 })).toBe('14 (w 8, nb 3, lb 3)')
    expect(extrasText({ wide: 0, no_ball: 0, bye: 0, leg_bye: 0, penalty: 5, total: 5 })).toBe('5 (pen 5)')
    expect(extrasText({ wide: 0, no_ball: 0, bye: 0, leg_bye: 0, penalty: 0, total: 0 })).toBe('0')
  })

  it('provisional result: chase won, tie, defended', () => {
    const base = { target: 232, allOut: 10, chasingName: 'BCC', defendingName: 'Reiger Park' }
    expect(provisionalResult({ ...base, runs: 232, wickets: 6 })).toBe('BCC won by 4 wickets')
    expect(provisionalResult({ ...base, runs: 233, wickets: 9 })).toBe('BCC won by 1 wicket')
    expect(provisionalResult({ ...base, runs: 231, wickets: 10 })).toBe('Match tied')
    expect(provisionalResult({ ...base, runs: 230, wickets: 10 })).toBe('Reiger Park won by 1 run')
    expect(provisionalResult({ ...base, runs: 200, wickets: 4 })).toBe('Reiger Park won by 31 runs')
  })
})
