import { expect, it } from 'vitest'
import { inningsScore, sideNames, sideScores } from '../match-header'

const st = (batting_side: 'home' | 'away', innings_number: number, total_runs: number, wickets: number, legal_balls: number) =>
  ({ batting_side, innings_number, total_runs, wickets, legal_balls })

it('inningsScore', () => {
  expect(inningsScore(61, 2, 40)).toBe('61/2 (6.4 ov)')
  expect(inningsScore(0, 0, 0)).toBe('0/0 (0.0 ov)')
})

it('sideScores: each side in innings order, yet to bat is null', () => {
  expect(sideScores([st('away', 1, 150, 8, 120)], 'home')).toEqual({ home: null, away: '150/8 (20.0 ov)' })
  expect(sideScores([st('home', 3, 90, 4, 60), st('home', 1, 200, 10, 300), st('away', 2, 180, 10, 280)], 'home'))
    .toEqual({ home: '200/10 (50.0 ov) & 90/4 (10.0 ov)', away: '180/10 (46.4 ov)' })
})

it('sideScores: a result entered by hand wins, mapped to our side', () => {
  expect(sideScores([], 'away', { ours: '145/6', theirs: '144/9' })).toEqual({ away: '145/6', home: '144/9' })
  expect(sideScores([], 'away', { ours: null, theirs: null })).toEqual({ home: null, away: null })
})

it('sideNames: home first', () => {
  expect(sideNames({ our_team_side: 'away', opponent: { canonical_name: 'Hillcrest CC' } }, 'RCC')).toEqual({ home: 'Hillcrest CC', away: 'RCC' })
})
