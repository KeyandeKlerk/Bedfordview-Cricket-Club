import { describe, it, expect } from 'vitest'
import { foldPhases, runsPerSeason, withSeasons } from '../profileHelpers'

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

describe('season order', () => {
  const seasons = [
    { id: 's2', name: '2026/27', start_date: '2026-09-01' },
    { id: 's1', name: '2025/26', start_date: '2025-09-01' },
    { id: 's0', name: '2024/25', start_date: '2024-09-01' },
  ]
  // As the view returns them: most runs first.
  const byRuns = [
    { season_id: 's1', total_runs: 400, team_category: 'senior' },
    { season_id: 's2', total_runs: 300, team_category: 'senior' },
    { season_id: 's0', total_runs: 50, team_category: 'senior' },
    { season_id: 's0', total_runs: 20, team_category: 'junior' },
  ]

  it('lists seasons newest first, whatever the runs', () => {
    expect(withSeasons(byRuns, seasons).map(r => r.seasons.name)).toEqual(['2026/27', '2025/26', '2024/25', '2024/25'])
  })

  it('charts oldest to newest, one point per season', () => {
    expect(runsPerSeason(withSeasons(byRuns, seasons))).toEqual([
      { season: '2024/25', value: 70 }, { season: '2025/26', value: 400 }, { season: '2026/27', value: 300 },
    ])
  })
})
