import { describe, expect, it } from 'vitest'
import { lowestPrice, seasonRecord } from '../home'

const r = (result_type: 'win' | 'loss' | 'tie' | 'no_result' | 'abandoned' | 'draw', winning_side: 'home' | 'away' | null = null) =>
  ({ result_type, winning_side, our_team_side: 'home' as const })

describe('seasonRecord', () => {
  it('counts wins and losses from the structured result, whichever side we were', () => {
    expect(seasonRecord([r('win', 'home'), r('win', 'away'), r('loss'), r('tie')])).toEqual({ played: 4, won: 1, lost: 2, winRate: 25 })
  })
  it('no result and abandoned do not count against the win rate', () => {
    expect(seasonRecord([r('win', 'home'), r('no_result'), r('abandoned')])).toEqual({ played: 3, won: 1, lost: 0, winRate: 100 })
  })
  it('no rate before anything was decided', () => {
    expect(seasonRecord([])).toEqual({ played: 0, won: 0, lost: 0, winRate: null })
    expect(seasonRecord([r('abandoned')]).winRate).toBeNull()
  })
})

it('lowestPrice', () => {
  expect(lowestPrice([{ price_cents: 50000 }, { price_cents: 20000 }])).toBe(20000)
  expect(lowestPrice([])).toBeNull()
})
