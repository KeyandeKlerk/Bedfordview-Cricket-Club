'use client'
import { competitionLabel } from '@/lib/cricket/match-label'
import { createBrowserDb } from '@/lib/supabase/browser'
import { listSeasons } from '@/lib/db/club'
import { listBattingForMatches, listInningsForMatches, listResults, type BattingLine, type InningsPublic, type MatchWithRefs } from '@/lib/db/cricket'
import { useEffect, useState, useMemo } from 'react'
import { useClub } from '@/components/layout/SessionProvider'
import { allStatsRows, overScoring } from '@/lib/db/stats'

/** Filter value for matches without a competition. */
const FRIENDLY = 'friendly'

export function useAnalytics() {
  const club = useClub()
  const [selectedSeasonId, setSelectedSeasonId] = useState<string | 'career'>('career')
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string | 'all'>('all')
  const [seasons, setSeasons] = useState<any[]>([])
  const [matches, setMatches] = useState<MatchWithRefs[]>([])
  const [innings, setInnings] = useState<InningsPublic[]>([])
  const [batting, setBatting] = useState<BattingLine[]>([])
  const [loading, setLoading] = useState(true)
  const [overRows, setOverRows] = useState<Awaited<ReturnType<typeof overScoring>>>([])

  // Init: load seasons and every completed match (results list, paged)
  useEffect(() => {
    async function init() {
      try {
        const db = createBrowserDb()
        const all: MatchWithRefs[] = []
        for (let page = 0; page < 50; page++) {
          const rows = await listResults(db, { page })
          all.push(...rows)
          if (rows.length < 100) break
        }
        const seasonList = await listSeasons(db)
        setSeasons(seasonList)
        // A result entered by hand was never scored (no toss): it has nothing to analyse.
        setMatches(all.filter(m => m.toss_decision).sort((a, b) => a.match_date.localeCompare(b.match_date)))
        const active = seasonList.find(s => s.is_active)
        setSelectedSeasonId(active ? active.id : 'career')
      } catch {
        setMatches([])
      }
      setLoading(false)
    }
    init()
  }, [])

  const competitions = useMemo(() => {
    const map = new Map<string, string>()
    for (const m of matches) map.set(m.competition_id ?? FRIENDLY, competitionLabel(m))
    return [...map].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [matches])

  const filteredMatches = useMemo(() => {
    let ms = selectedSeasonId === 'career' ? matches : matches.filter(m => m.season_id === selectedSeasonId)
    if (selectedCompetitionId !== 'all') ms = ms.filter(m => (m.competition_id ?? FRIENDLY) === selectedCompetitionId)
    return ms
  }, [matches, selectedSeasonId, selectedCompetitionId])

  // Per-match scorecards and innings for the selected set (views, never raw balls)
  useEffect(() => {
    let cancelled = false
    async function load() {
      const ids = filteredMatches.map(m => m.id)
      if (ids.length === 0) { setInnings([]); setBatting([]); return }
      setLoading(true)
      try {
        const db = createBrowserDb()
        const [inn, bat] = await Promise.all([listInningsForMatches(db, ids), listBattingForMatches(db, ids)])
        if (cancelled) return
        setInnings(inn)
        setBatting(bat)
      } catch {
        if (!cancelled) { setInnings([]); setBatting([]) }
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [filteredMatches])

  // Run rate by over comes from the over_scoring_stats view (filtered in SQL), not from raw balls.
  useEffect(() => {
    let cancelled = false
    async function loadOvers() {
      try {
        const db = createBrowserDb()
        const rows = await allStatsRows((page) => overScoring(db, {
          page,
          seasonId: selectedSeasonId === 'career' ? undefined : selectedSeasonId,
          competitionId: selectedCompetitionId === 'all' ? undefined : selectedCompetitionId === FRIENDLY ? null : selectedCompetitionId,
        }))
        if (!cancelled) setOverRows(rows)
      } catch {
        if (!cancelled) setOverRows([])
      }
    }
    loadOvers()
    return () => { cancelled = true }
  }, [selectedSeasonId, selectedCompetitionId])

  const runRateByOver = useMemo(() => {
    const byOver = new Map<number, { runs: number; innings: number }>()
    for (const r of overRows) {
      const cur = byOver.get(r.over_number ?? 0) ?? { runs: 0, innings: 0 }
      cur.runs += r.total_runs ?? 0
      cur.innings += r.innings_count ?? 0
      byOver.set(r.over_number ?? 0, cur)
    }
    return [...byOver.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([over, v]) => ({ over: over + 1, avgRuns: v.innings > 0 ? Number((v.runs / v.innings).toFixed(1)) : 0 }))
  }, [overRows])

  // Section 1: Results Timeline
  const results = useMemo(
    () =>
      filteredMatches.map(m => ({
        ...m,
        isWin: m.result_type === 'win',
        isTie: m.result_type === 'tie' || m.result_type === 'no_result' || m.result_type === 'draw' || m.result_type === 'abandoned',
        opponentName: m.opponent?.canonical_name ?? 'Unknown',
        dateStr: new Date(m.match_date).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }),
      })),
    [filteredMatches]
  )

  const wins = results.filter(r => r.isWin).length
  const losses = results.filter(r => !r.isWin && !r.isTie).length
  const ties = results.filter(r => r.isTie).length
  const winRate = results.length > 0 ? Math.round((wins / results.length) * 100) : 0

  // Our batting innings IDs
  const bccBattingInningsIds = useMemo(() => {
    const set = new Set<string>()
    for (const m of filteredMatches) {
      const mInnings = innings.filter(i => i.match_id === m.id)
      for (const inn of mInnings) {
        if (inn.batting_side === m.our_team_side) set.add(inn.id)
      }
    }
    return set
  }, [filteredMatches, innings])

  // Section 2: Batting Order Contribution
  const battingOrderContrib = useMemo(() => {
    const bccBat = batting.filter(b => bccBattingInningsIds.has(b.innings_id!))
    const totalRuns = bccBat.reduce((s, b) => s + (b.runs ?? 0), 0) || 1
    const tiers = [
      { label: 'Top 3', min: 1, max: 3, color: 'rgb(var(--c-sky))' },
      { label: 'Middle Order (4-7)', min: 4, max: 7, color: 'rgb(var(--c-blue-mid))' },
      { label: 'Lower Order (8-11)', min: 8, max: 11, color: 'rgb(var(--c-indigo))' },
    ]
    return tiers.map(t => {
      const rows = bccBat.filter(
        b =>
          (b.actual_batting_position ?? 99) >= t.min &&
          (b.actual_batting_position ?? 99) <= t.max
      )
      const runs = rows.reduce((s, b) => s + (b.runs ?? 0), 0)
      const dismissed = rows.filter(b => b.dismissal_type).length
      return {
        ...t,
        runs,
        pct: Math.round((runs / totalRuns) * 100),
        innings: rows.length,
        avg: dismissed > 0 ? (runs / dismissed).toFixed(1) : '—',
      }
    })
  }, [batting, bccBattingInningsIds])

  // Section 3: Chasing vs Defending
  const chasingDefending = useMemo(() => {
    const chasing: any[] = []
    const defending: any[] = []
    for (const m of filteredMatches) {
      const mInnings = innings.filter(i => i.match_id === m.id)
      const bccInn = mInnings.find(i => i.batting_side === m.our_team_side)
      if (!bccInn) continue
      const isChasing = bccInn.innings_number === 2
      const group = isChasing ? chasing : defending
      group.push(m)
    }
    const calc = (arr: any[]) => {
      const w = arr.filter(m => m.result_type === 'win').length
      return {
        total: arr.length,
        wins: w,
        winRate: arr.length > 0 ? Math.round((w / arr.length) * 100) : 0,
      }
    }
    return { chasing: calc(chasing), defending: calc(defending) }
  }, [filteredMatches, innings])

  // Section 5: Opening Partnerships
  const openingPartnerships = useMemo(() => {
    const inningsMap: Record<string, any[]> = {}
    for (const b of batting) {
      if (!b.innings_id || !bccBattingInningsIds.has(b.innings_id)) continue
      if (!inningsMap[b.innings_id]) inningsMap[b.innings_id] = []
      inningsMap[b.innings_id].push(b)
    }
    const pairMap: Record<
      string,
      { p1: string; p2: string; innings: number; totalRuns: number; best: number }
    > = {}
    for (const [, rows] of Object.entries(inningsMap)) {
      const op1 = rows.find(r => r.actual_batting_position === 1)
      const op2 = rows.find(r => r.actual_batting_position === 2)
      if (!op1 || !op2 || !op1.player_id || !op2.player_id) continue
      const key = [op1.player_id, op2.player_id].sort().join('|')
      const combined = (op1.runs ?? 0) + (op2.runs ?? 0)
      if (!pairMap[key])
        pairMap[key] = { p1: op1.player_name, p2: op2.player_name, innings: 0, totalRuns: 0, best: 0 }
      pairMap[key].innings += 1
      pairMap[key].totalRuns += combined
      pairMap[key].best = Math.max(pairMap[key].best, combined)
    }
    return Object.values(pairMap)
      .map(p => ({ ...p, avg: p.innings > 0 ? (p.totalRuns / p.innings).toFixed(1) : '—' }))
      .sort((a, b) => b.totalRuns - a.totalRuns)
  }, [batting, bccBattingInningsIds])

  // Section 6: Player Utilisation
  const playerUtilisation = useMemo(() => {
    const matchMap: Record<string, { name: string; matches: Set<string> }> = {}
    for (const b of batting) {
      if (!b.player_id || !b.player_name) continue
      if (!matchMap[b.player_id]) matchMap[b.player_id] = { name: b.player_name, matches: new Set() }
      matchMap[b.player_id].matches.add(b.match_id)
    }
    const total = filteredMatches.length || 1
    return Object.entries(matchMap)
      .map(([, { name, matches }]) => ({
        name,
        count: matches.size,
        pct: Math.round((matches.size / total) * 100),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20)
  }, [batting, filteredMatches])

  // Section 7: Head-to-Head
  const headToHead = useMemo(() => {
    const oppMap: Record<
      string,
      { name: string; matches: number; wins: number; lastResult: string; lastDate: string }
    > = {}
    for (const m of filteredMatches) {
      const oppId = m.opponent_id
      const name = m.opponent?.canonical_name ?? 'Unknown'
      if (!oppMap[oppId]) oppMap[oppId] = { name, matches: 0, wins: 0, lastResult: '', lastDate: '' }
      oppMap[oppId].matches += 1
      if (m.result_type === 'win') oppMap[oppId].wins += 1
      oppMap[oppId].lastResult = m.result_text ?? ''
      oppMap[oppId].lastDate = m.match_date
    }
    return Object.values(oppMap)
      .map(o => ({ ...o, winRate: Math.round((o.wins / o.matches) * 100) }))
      .sort((a, b) => b.matches - a.matches)
  }, [filteredMatches])


  return {
    club, selectedSeasonId, setSelectedSeasonId, selectedCompetitionId, setSelectedCompetitionId, seasons, setSeasons, matches, setMatches, innings, setInnings, batting, setBatting, loading, setLoading, overRows, setOverRows, competitions, filteredMatches, runRateByOver, results, wins, losses, ties, winRate, bccBattingInningsIds, battingOrderContrib, chasingDefending, openingPartnerships, playerUtilisation, headToHead
  }
}

export type AnalyticsState = ReturnType<typeof useAnalytics>
