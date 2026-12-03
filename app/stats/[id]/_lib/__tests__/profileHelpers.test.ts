import { describe, it, expect } from 'vitest'
import { foldPhases } from '../profileHelpers'

const rows = [
  { phase: 'death', team_category: 'senior', balls: 6, runs: 10 },
  { phase: 'powerplay', team_category: 'senior', balls: 12, runs: 20 },
  { phase: 'powerplay', team_category: 'junior', balls: 6, runs: 5 },
  { phase: 'powerplay', team_category: 'senior', balls: 6, runs: 8 },
]

describe('foldPhases', () => {
  it('sums rows per phase in powerplay, middle, death order and skips empty phases', () => {
    const out = foldPhases(rows, 'all', ['balls', 'runs'])
    expect(out.map(r => r.phase)).toEqual(['powerplay', 'death'])
    expect(out[0]).toMatchObject({ balls: 24, runs: 33 })
  })

  it('honours the category pill', () => {
    const out = foldPhases(rows, 'junior', ['balls', 'runs'])
    expect(out).toEqual([{ phase: 'powerplay', balls: 6, runs: 5 }])
  })
})
