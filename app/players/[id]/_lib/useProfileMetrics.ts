'use client'
import { useMemo } from 'react'
import { labelDismissal } from '@/lib/stats/formatters'
import { PHASE_LABEL, foldPhases } from './profileHelpers'
import type { ProfileData } from './useProfileData'
import type { ProfileCareer } from './useProfileCareer'

export function useProfileMetrics(input: ProfileData & ProfileCareer) {
  const { categoryFilter, matchOpponentMap, matchWinMap, reliabilityData, phaseBatRowsAll, phaseBowlRowsAll, intentRows, wicketRows, consistencyRows, impactRows, careerBat, careerBowl, careerField, filteredBattingLog, filteredBowlingLog } = input

  // ── Wave 3 computed stats ─────────────────────────────────────────────────

  // 1. Boundary rate
  const boundaryRate = useMemo(() => {
    if (!careerBat?.total_runs) return null
    const br = (Number(careerBat.fours) * 4 + Number(careerBat.sixes) * 6)
    return Math.round((br / Number(careerBat.total_runs)) * 100)
  }, [careerBat])

  // 2. Consistency score (% of innings at/above own average)
  const consistencyScore = useMemo(() => {
    if (!careerBat?.average || !filteredBattingLog.length) return null
    const avg = Number(careerBat.average)
    const above = filteredBattingLog.filter(i => (i.runs ?? 0) >= avg).length
    return Math.round((above / filteredBattingLog.length) * 100)
  }, [careerBat, filteredBattingLog])

  // 3. Conversion rate (50s converted to 100s)
  const conversionRate = useMemo(() => {
    const f = Number(careerBat?.fifties ?? 0)
    const h = Number(careerBat?.hundreds ?? 0)
    if (f + h === 0) return null
    return Math.round((h / (f + h)) * 100)
  }, [careerBat])

  // Phase / scoring-intent rows are per (season, category); fold them (respecting the category pill).
  const phaseBatRows = useMemo(() => foldPhases(phaseBatRowsAll, categoryFilter, ['balls', 'runs', 'dismissals', 'dot_balls', 'boundaries']).map(r => ({
    ...r, strike_rate: r.balls > 0 ? (r.runs / r.balls) * 100 : null,
  })), [phaseBatRowsAll, categoryFilter])
  const phaseBowlRows = useMemo(() => foldPhases(phaseBowlRowsAll, categoryFilter, ['legal_balls', 'runs_conceded', 'wickets', 'dot_balls', 'boundaries']).map(r => ({
    ...r, economy: r.legal_balls > 0 ? r.runs_conceded / (r.legal_balls / 6) : null,
  })), [phaseBowlRowsAll, categoryFilter])
  const scoringIntentRow = useMemo(() => {
    const rows = categoryFilter === 'all' ? intentRows : intentRows.filter(r => r.team_category === categoryFilter)
    if (!rows.length) return null
    const sum = (k: string) => rows.reduce((t, r) => t + Number(r[k] ?? 0), 0)
    return { legal_balls: sum('legal_balls'), dots: sum('dots'), singles: sum('singles'), twos: sum('twos'), threes: sum('threes'), fours: sum('fours'), sixes: sum('sixes') }
  }, [intentRows, categoryFilter])

  // 4. Batting dot ball %
  const batDotPct = useMemo(() => {
    const si = scoringIntentRow
    if (!si?.legal_balls) return null
    return Math.round((si.dots / si.legal_balls) * 100)
  }, [scoringIntentRow])

  // 5. Batting phase analysis
  const battingPhase = useMemo(() => phaseBatRows
    .map(r => ({
      label: PHASE_LABEL[r.phase] ?? r.phase,
      balls: r.balls,
      runs: r.runs,
      wickets: r.dismissals,
      sr: r.balls > 0 ? ((r.runs / r.balls) * 100).toFixed(1) : '—',
    }))
    .filter(ph => ph.balls > 0), [phaseBatRows])

  // 6. Scoring breakdown
  const scoringBreakdown = useMemo(() => {
    const si = scoringIntentRow
    if (!si) return []
    const total = si.dots + si.singles + si.twos + si.threes + si.fours + si.sixes
    if (!total) return []
    return [
      { label: 'Dot balls', key: 'dots', color: 'rgb(var(--c-red))' },
      { label: 'Singles',   key: 'singles', color: 'rgb(var(--c-blue-mid))' },
      { label: 'Twos',      key: 'twos', color: 'rgb(var(--c-indigo))' },
      { label: 'Threes',    key: 'threes', color: 'rgb(var(--c-violet))' },
      { label: 'Fours',     key: 'fours', color: 'rgb(var(--c-sky))' },
      { label: 'Sixes',     key: 'sixes', color: 'rgb(var(--c-amber))' },
    ].map(x => {
      const count = (si as any)[x.key] as number
      return { ...x, count, pct: Math.round((count / total) * 100) }
    }).filter(x => x.count > 0)
  }, [scoringIntentRow])

  // 7. Performance vs opponent (batting)
  const oppPerformance = useMemo(() => {
    if (!filteredBattingLog.length || !Object.keys(matchOpponentMap).length) return []
    const map: Record<string, { runs: number; innings: number; dismissals: number }> = {}
    for (const inn of filteredBattingLog) {
      const opp = inn.match_id ? matchOpponentMap[inn.match_id] : null
      if (!opp) continue
      if (!map[opp]) map[opp] = { runs: 0, innings: 0, dismissals: 0 }
      map[opp].runs += inn.runs ?? 0
      map[opp].innings += 1
      if (inn.dismissal_type) map[opp].dismissals += 1
    }
    return Object.entries(map)
      .map(([opp, { runs, innings, dismissals }]) => ({
        opponent: opp, innings, runs,
        avg: dismissals > 0 ? (runs / dismissals).toFixed(1) : runs > 0 ? '∞' : '—',
      }))
      .sort((a, b) => b.runs - a.runs)
  }, [filteredBattingLog, matchOpponentMap])

  // 8. Batting win/loss
  const batWinLoss = useMemo(() => {
    const isWin = (id: string | null) => id ? !!matchWinMap[id] : false
    const wins = filteredBattingLog.filter(i => isWin(i.match_id))
    const losses = filteredBattingLog.filter(i => !isWin(i.match_id) && i.match_id)
    const calc = (arr: typeof filteredBattingLog) => {
      const dismissed = arr.filter(i => i.dismissal_type).length
      const runs = arr.reduce((s, i) => s + (i.runs ?? 0), 0)
      const balls = arr.reduce((s, i) => s + (i.balls_faced ?? 0), 0)
      return {
        innings: arr.length,
        avg: dismissed > 0 ? (runs / dismissed).toFixed(1) : '—',
        sr: balls > 0 ? ((runs / balls) * 100).toFixed(1) : '—',
      }
    }
    return [
      { label: 'Wins',   color: 'rgb(var(--c-green-bright))', ...calc(wins) },
      { label: 'Losses', color: 'rgb(var(--c-red-bright))', ...calc(losses) },
    ]
  }, [filteredBattingLog, matchWinMap])

  // 9. Bowling phase
  const bowlingPhase = useMemo(() => phaseBowlRows
    .map(r => ({
      label: PHASE_LABEL[r.phase] ?? r.phase,
      legalBalls: r.legal_balls,
      runs: r.runs_conceded,
      wickets: r.wickets,
      economy: r.legal_balls > 0 ? (r.runs_conceded / (r.legal_balls / 6)).toFixed(2) : '—',
    }))
    .filter(ph => ph.legalBalls > 0), [phaseBowlRows])

  // 10. Bowling dot ball %
  const bowlDotPct = useMemo(() => {
    const legal = phaseBowlRows.reduce((t, r) => t + r.legal_balls, 0)
    if (!legal) return null
    return Math.round((phaseBowlRows.reduce((t, r) => t + r.dot_balls, 0) / legal) * 100)
  }, [phaseBowlRows])

  const wicketsInCategory = useMemo(
    () => categoryFilter === 'all' ? wicketRows : wicketRows.filter(r => r.team_category === categoryFilter),
    [wicketRows, categoryFilter])

  const wicketTypes = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const r of wicketsInCategory) counts[r.dismissal_type] = (counts[r.dismissal_type] ?? 0) + r.wickets
    return Object.entries(counts)
      .map(([type, count]) => ({ type, label: labelDismissal(type), count }))
      .sort((a, b) => b.count - a.count)
  }, [wicketsInCategory])

  const wicketOvers = useMemo(() => {
    const map: Record<number, number> = {}
    for (const r of wicketsInCategory) map[r.over_number + 1] = (map[r.over_number + 1] ?? 0) + r.wickets
    return Object.entries(map).map(([ov, count]) => ({ over: Number(ov), count })).sort((a, b) => a.over - b.over)
  }, [wicketsInCategory])

  const impactWickets = useMemo(() => {
    const t = { top: 0, middle: 0, tail: 0 }
    for (const r of wicketsInCategory) t[r.batting_tier as 'top' | 'middle' | 'tail'] += r.wickets
    return [
      { label: 'Top Order (1-3)', count: t.top, color: 'rgb(var(--c-sky))' },
      { label: 'Middle (4-7)', count: t.middle, color: 'rgb(var(--c-blue-mid))' },
      { label: 'Tail (8-11)', count: t.tail, color: 'rgb(var(--c-indigo))' },
    ].filter(x => x.count > 0)
  }, [wicketsInCategory])

  // 1 - sigma/mean of runs per over, from the per-bowler sums (n, sum, sum of squares)
  const overConsistencyScore = useMemo(() => {
    const rows = categoryFilter === 'all' ? consistencyRows : consistencyRows.filter(r => r.team_category === categoryFilter)
    const n = rows.reduce((t, r) => t + r.overs, 0)
    if (n < 2) return null
    const sum = rows.reduce((t, r) => t + r.runs_total, 0)
    const sq = rows.reduce((t, r) => t + r.runs_sq_total, 0)
    const mean = sum / n
    if (mean === 0) return null
    const variance = Math.max(0, sq / n - mean * mean)
    return Math.round(Math.max(0, 1 - Math.sqrt(variance) / mean) * 100)
  }, [consistencyRows, categoryFilter])

  // 13. Bowling win/loss
  const bowlWinLoss = useMemo(() => {
    const isWin = (id: string | null) => id ? !!matchWinMap[id] : false
    const wins = filteredBowlingLog.filter(i => isWin(i.match_id))
    const losses = filteredBowlingLog.filter(i => !isWin(i.match_id) && i.match_id)
    const calc = (arr: typeof filteredBowlingLog) => {
      const balls = arr.reduce((s, i) => s + (i.legal_balls ?? 0), 0)
      const runs = arr.reduce((s, i) => s + (i.runs_conceded ?? 0), 0)
      return {
        innings: arr.length,
        wickets: arr.reduce((s, i) => s + (i.wickets ?? 0), 0),
        economy: balls > 0 ? (runs / (balls / 6)).toFixed(2) : '—',
      }
    }
    return [
      { label: 'Wins',   color: 'rgb(var(--c-green-bright))', ...calc(wins) },
      { label: 'Losses', color: 'rgb(var(--c-red-bright))', ...calc(losses) },
    ]
  }, [filteredBowlingLog, matchWinMap])

  // ── New batting metrics ───────────────────────────────────────────────────

  const strikeRotationRate = useMemo(() => {
    const si = scoringIntentRow
    if (!si?.legal_balls) return null
    return Math.round(((si.singles + si.twos) / si.legal_balls) * 100)
  }, [scoringIntentRow])

  const scoringFrequency = useMemo(() => {
    const si = scoringIntentRow
    if (!si?.legal_balls) return null
    return Math.round(((si.legal_balls - si.dots) / si.legal_balls) * 100)
  }, [scoringIntentRow])

  // Strike rate in the death phase
  const clutchScoringIndex = useMemo(() => {
    const d = phaseBatRows.find(r => r.phase === 'death')
    if (!d?.balls) return null
    return ((d.runs / d.balls) * 100).toFixed(1)
  }, [phaseBatRows])

  // ── New bowling metrics ───────────────────────────────────────────────────

  // Wickets weighted by phase (powerplay 1.0, middle 1.2, death 1.5)
  const wicketImpactScore = useMemo(() => {
    const w = (ph: string) => (ph === 'powerplay' ? 1.0 : ph === 'middle' ? 1.2 : 1.5)
    const total = phaseBowlRows.reduce((t, r) => t + r.wickets * w(r.phase), 0)
    return total > 0 ? total.toFixed(1) : null
  }, [phaseBowlRows])

  const dotToBoundaryRatio = useMemo(() => {
    const dots = phaseBowlRows.reduce((t, r) => t + r.dot_balls, 0)
    const boundaries = phaseBowlRows.reduce((t, r) => t + r.boundaries, 0)
    if (!boundaries) return null
    return (dots / boundaries).toFixed(1)
  }, [phaseBowlRows])

  // ── New fielding metrics ──────────────────────────────────────────────────

  const matchImpactFrequency = useMemo(() => {
    if (!careerField?.matches || careerField.matches === 0) return null
    const rows = categoryFilter === 'all' ? impactRows : impactRows.filter(r => r.team_category === categoryFilter)
    const unique = rows.reduce((t, r) => t + r.matches_with_dismissal, 0)
    return Math.round((unique / careerField.matches) * 100)
  }, [careerField, impactRows, categoryFilter])

  const fieldingPerMatch = useMemo(() => {
    const m = careerField?.matches
    if (!m || m === 0) return null
    return ((careerField.total_dismissals ?? 0) / m).toFixed(2)
  }, [careerField])

  // ── General Insights metrics ──────────────────────────────────────────────

  const playerImpactScore = useMemo(() => {
    const m = Math.max(
      Number(careerBat?.matches ?? 0),
      Number(careerBowl?.matches ?? 0),
      Number(careerField?.matches ?? 0),
      1,
    )
    const bat = Number(careerBat?.total_runs ?? 0) / m
    const bowl = (Number(careerBowl?.wickets ?? 0) * 10) / m
    const field = (Number(careerField?.total_dismissals ?? 0) * 5) / m
    const score = bat * 0.4 + bowl * 0.4 + field * 0.2
    return score > 0 ? score.toFixed(1) : null
  }, [careerBat, careerBowl, careerField])

  const reliabilityIndex = useMemo(() => {
    if (!reliabilityData?.length) return null
    const totalSel = reliabilityData.reduce((s: number, r: any) => s + Number(r.times_selected ?? 0), 0)
    const w = (r: any) => Number(r.times_selected ?? 0) || 1
    const sumW = totalSel || reliabilityData.length
    const avgAvail = reliabilityData.reduce((s: number, r: any) => s + Number(r.availability_rate ?? 0) * w(r), 0) / sumW
    const avgCommit = reliabilityData.reduce((s: number, r: any) => s + Math.max(0, Number(r.commitment_rate ?? 0)) * w(r), 0) / sumW
    if (!filteredBattingLog.length) return null
    const runs = filteredBattingLog.map(i => i.runs ?? 0)
    const mean = runs.reduce((s, r) => s + r, 0) / runs.length
    if (mean === 0) return null
    const stdDev = Math.sqrt(runs.reduce((s, r) => s + (r - mean) ** 2, 0) / runs.length)
    const consistency = Math.max(0, 1 - stdDev / mean)
    return ((avgAvail / 100) * (avgCommit / 100) * consistency * 100).toFixed(1)
  }, [reliabilityData, filteredBattingLog])

  const matchInfluenceScore = useMemo(() => {
    const m = Math.max(Number(careerBat?.matches ?? 0), Number(careerBowl?.matches ?? 0), 1)
    const deathRuns = phaseBatRows.filter(r => r.phase === 'death').reduce((t, r) => t + r.runs, 0)
    const wkts = Number(careerBowl?.wickets ?? 0)
    const score = (wkts + deathRuns) / m
    return score > 0 ? score.toFixed(2) : null
  }, [phaseBatRows, careerBat, careerBowl])


  return {
    boundaryRate, consistencyScore, conversionRate, phaseBatRows, phaseBowlRows, scoringIntentRow, batDotPct, battingPhase, scoringBreakdown, oppPerformance, batWinLoss, bowlingPhase, bowlDotPct, wicketsInCategory, wicketTypes, wicketOvers, impactWickets, overConsistencyScore, bowlWinLoss, strikeRotationRate, scoringFrequency, clutchScoringIndex, wicketImpactScore, dotToBoundaryRatio, matchImpactFrequency, fieldingPerMatch, playerImpactScore, reliabilityIndex, matchInfluenceScore
  }
}
