import { describe, expect, it } from 'vitest'
import { matchStars } from '../match-stars'

const bat = (player_name: string, runs: number, balls_faced: number, not_out = false) => ({ player_name, runs, balls_faced, not_out })
const bowl = (player_name: string, wickets: number, runs_conceded: number) => ({ player_name, wickets, runs_conceded })

describe('matchStars', () => {
  it('picks across both innings, breaking ties sensibly', () => {
    const s = matchStars([
      { batting: [bat('Pat', 45, 30), bat('Alex', 45, 28, true)], bowling: [bowl('Opp A', 2, 20)], partnerships: [{ runs: 60, balls: 40, batter1: 'Pat', batter2: 'Alex' }] },
      { batting: [bat('Opp B', 30, 25)], bowling: [bowl('Sam', 3, 25), bowl('Kim', 3, 18)], partnerships: [{ runs: 20, balls: 15, batter1: 'Opp B', batter2: 'Opp C' }] },
    ])
    expect(s.topBat).toEqual({ name: 'Alex', runs: 45, balls: 28, notOut: true })
    expect(s.bestBowl).toEqual({ name: 'Kim', wickets: 3, runs: 18 })
    expect(s.topPartnership).toMatchObject({ runs: 60, batter1: 'Pat' })
  })
  it('nothing to pick from: nulls', () => {
    expect(matchStars([{ batting: [bat('Did not face', 0, 0)], bowling: [], partnerships: [{ runs: 0, balls: 1, batter1: 'a', batter2: 'b' }] }]))
      .toEqual({ topBat: null, bestBowl: null, topPartnership: null })
  })
})
