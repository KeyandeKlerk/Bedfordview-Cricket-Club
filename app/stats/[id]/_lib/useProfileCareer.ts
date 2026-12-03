'use client'
import { useEffect, useMemo } from 'react'
import { labelDismissal } from '@/lib/stats/formatters'
import type { CareerBatting, CareerBowling, CareerFielding } from './types'
import type { ProfileData } from './useProfileData'

export function useProfileCareer(input: ProfileData) {
  const { setTab, categoryFilter, careerBatRows, careerBowlRows, careerFieldRows, seasonBat, seasonBowl, seasonField, battingLog, bowlingLog, loading, showAllBat, showAllBowl, matchCategoryMap } = input

  // ── Derived career rows (category-aware) ────────────────────────────────

  const availableCategories = useMemo(() => {
    const cats = new Set([
      ...careerBatRows.map(r => r.team_category),
      ...careerBowlRows.map(r => r.team_category),
      ...careerFieldRows.map(r => r.team_category),
    ])
    return [...cats].filter(Boolean) as string[]
  }, [careerBatRows, careerBowlRows, careerFieldRows])

  const hasMultipleCategories = availableCategories.length > 1

  const careerBat = useMemo((): CareerBatting | null => {
    const rows = categoryFilter === 'all'
      ? careerBatRows
      : careerBatRows.filter(r => r.team_category === categoryFilter)
    if (!rows.length) return null
    const dismissals = rows.reduce((s, r) => s + Number(r.dismissals ?? 0), 0)
    const total_runs = rows.reduce((s, r) => s + Number(r.total_runs ?? 0), 0)
    const balls_faced = rows.reduce((s, r) => s + Number(r.balls_faced ?? 0), 0)
    return {
      ...rows[0],
      matches: rows.reduce((s, r) => s + Number(r.matches ?? 0), 0),
      innings: rows.reduce((s, r) => s + Number(r.innings ?? 0), 0),
      not_outs: rows.reduce((s, r) => s + Number(r.not_outs ?? 0), 0),
      total_runs,
      highest_score: Math.max(...rows.map(r => Number(r.highest_score ?? 0))),
      fifties: rows.reduce((s, r) => s + Number(r.fifties ?? 0), 0),
      hundreds: rows.reduce((s, r) => s + Number(r.hundreds ?? 0), 0),
      ducks: rows.reduce((s, r) => s + Number(r.ducks ?? 0), 0),
      fours: rows.reduce((s, r) => s + Number(r.fours ?? 0), 0),
      sixes: rows.reduce((s, r) => s + Number(r.sixes ?? 0), 0),
      balls_faced,
      dismissals,
      average: dismissals > 0 ? total_runs / dismissals : null,
      strike_rate: balls_faced > 0 ? (total_runs / balls_faced) * 100 : null,
    }
  }, [careerBatRows, categoryFilter])

  const careerBowl = useMemo((): CareerBowling | null => {
    const rows = categoryFilter === 'all'
      ? careerBowlRows
      : careerBowlRows.filter(r => r.team_category === categoryFilter)
    if (!rows.length) return null
    const legal_balls = rows.reduce((s, r) => s + Number(r.legal_balls ?? 0), 0)
    const runs_conceded = rows.reduce((s, r) => s + Number(r.runs_conceded ?? 0), 0)
    const best = rows.reduce((b, r) => {
      const bw = Number(b.best_bowling_wickets ?? 0)
      const rw = Number(r.best_bowling_wickets ?? 0)
      if (rw > bw) return r
      if (rw === bw && Number(r.best_bowling_runs ?? 999) < Number(b.best_bowling_runs ?? 999)) return r
      return b
    })
    return {
      ...rows[0],
      matches: rows.reduce((s, r) => s + Number(r.matches ?? 0), 0),
      legal_balls,
      runs_conceded,
      wickets: rows.reduce((s, r) => s + Number(r.wickets ?? 0), 0),
      maidens: rows.reduce((s, r) => s + Number(r.maidens ?? 0), 0),
      wides: rows.reduce((s, r) => s + Number(r.wides ?? 0), 0),
      no_balls: rows.reduce((s, r) => s + Number(r.no_balls ?? 0), 0),
      boundaries: rows.reduce((s, r) => s + Number((r as any).boundaries ?? 0), 0),
      best_bowling_wickets: best.best_bowling_wickets,
      best_bowling_runs: best.best_bowling_runs,
      economy: legal_balls > 0 ? (runs_conceded / (legal_balls / 6)) : null,
    }
  }, [careerBowlRows, categoryFilter])

  const careerField = useMemo((): CareerFielding | null => {
    const rows = categoryFilter === 'all'
      ? careerFieldRows
      : careerFieldRows.filter(r => r.team_category === categoryFilter)
    if (!rows.length) return null
    return {
      ...rows[0],
      matches: rows.reduce((s, r) => s + Number(r.matches ?? 0), 0),
      catches: rows.reduce((s, r) => s + Number(r.catches ?? 0), 0),
      caught_bowled: rows.reduce((s, r) => s + Number(r.caught_bowled ?? 0), 0),
      stumpings: rows.reduce((s, r) => s + Number(r.stumpings ?? 0), 0),
      run_outs: rows.reduce((s, r) => s + Number(r.run_outs ?? 0), 0),
      total_dismissals: rows.reduce((s, r) => s + Number(r.total_dismissals ?? 0), 0),
    }
  }, [careerFieldRows, categoryFilter])

  const filteredSeasonBat = useMemo(() =>
    categoryFilter === 'all' ? seasonBat : seasonBat.filter(s => (s as any).team_category === categoryFilter),
    [seasonBat, categoryFilter]
  )
  const filteredSeasonBowl = useMemo(() =>
    categoryFilter === 'all' ? seasonBowl : seasonBowl.filter(s => (s as any).team_category === categoryFilter),
    [seasonBowl, categoryFilter]
  )
  const filteredSeasonField = useMemo(() =>
    categoryFilter === 'all' ? seasonField : seasonField.filter(s => (s as any).team_category === categoryFilter),
    [seasonField, categoryFilter]
  )

  const filteredBattingLog = useMemo(() => {
    if (categoryFilter === 'all') return battingLog
    return battingLog.filter(inn => !inn.match_id || matchCategoryMap[inn.match_id] === categoryFilter)
  }, [battingLog, categoryFilter, matchCategoryMap])

  const filteredBowlingLog = useMemo(() => {
    if (categoryFilter === 'all') return bowlingLog
    return bowlingLog.filter(inn => !inn.match_id || matchCategoryMap[inn.match_id] === categoryFilter)
  }, [bowlingLog, categoryFilter, matchCategoryMap])

  // Auto-switch tab if no batting data but has bowling
  useEffect(() => {
    if (!loading && !careerBat && careerBowl) setTab('bowling')
  }, [loading, careerBat, careerBowl, setTab])

  // ── Derived data ──────────────────────────────────────────────────────────

  const dismissalCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const inn of filteredBattingLog) {
      const key = inn.dismissal_type ?? 'not_out'
      counts[key] = (counts[key] ?? 0) + 1
    }
    return Object.entries(counts)
      .map(([type, count]) => ({
        type,
        label: type === 'not_out' ? 'Not Out' : labelDismissal(type),
        count,
      }))
      .filter(d => d.type !== 'not_out')
      .sort((a, b) => b.count - a.count)
  }, [filteredBattingLog])

  const positionData = useMemo(() => {
    const posMap: Record<number, { total: number; count: number }> = {}
    for (const inn of filteredBattingLog) {
      if (inn.actual_batting_position == null || inn.runs == null) continue
      const pos = inn.actual_batting_position
      if (!posMap[pos]) posMap[pos] = { total: 0, count: 0 }
      posMap[pos].total += inn.runs
      posMap[pos].count += 1
    }
    return Object.entries(posMap)
      .map(([pos, { total, count }]) => ({
        position: Number(pos),
        avg: count > 0 ? total / count : 0,
        innings: count,
      }))
      .sort((a, b) => a.position - b.position)
  }, [filteredBattingLog])

  const visibleBatLog = showAllBat ? filteredBattingLog : filteredBattingLog.slice(0, 30)
  const visibleBowlLog = showAllBowl ? filteredBowlingLog : filteredBowlingLog.slice(0, 30)

  return {
    availableCategories, hasMultipleCategories, careerBat, careerBowl, careerField, filteredSeasonBat, filteredSeasonBowl, filteredSeasonField, filteredBattingLog, filteredBowlingLog, dismissalCounts, positionData, visibleBatLog, visibleBowlLog
  }
}

export type ProfileCareer = ReturnType<typeof useProfileCareer>
