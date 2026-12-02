'use client'
import { createBrowserDb } from '@/lib/supabase/browser'
import { getPlayerBattingBalls, type BallPublic } from '@/lib/db/cricket'
import { getEntitlements, hasFeature, listSeasons } from '@/lib/db/club'
import { getSquadPlayer } from '@/lib/db/people'
import {
  careerBatting, careerBowling, careerFielding, seasonBatting, seasonBowling, seasonFielding,
  bowlerWicketBreakdown, bowlerOverConsistency, fieldingMatchImpact,
  matchups, phaseBatting, phaseBowling, scoringIntent, dismissals as dismissalAnalysis,
  playerInnings, playerReliability,
} from '@/lib/db/stats'
import { listMatchesByIds } from '@/lib/db/cricket'
import { useEffect, useState, useMemo } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { useSession } from '@/components/layout/SessionProvider'
import { InfoTooltip } from '@/components/InfoTooltip'
import { overs, fmt, bestFigures, formatDate, labelDismissal, getPhaseLabel, bowlingAvgFmt } from '@/lib/stats/formatters'
import type { BattingInning, SeasonBatting } from '@/lib/stats/types'
import CSSBarChart from '@/components/stats/charts/CSSBarChart'
import ColorBarChart from '@/components/stats/charts/ColorBarChart'
import SVGLineChart from '@/components/stats/charts/SVGLineChart'
import FormGuide from '@/components/stats/charts/FormGuide'
import ScatterPlot from '@/components/stats/charts/ScatterPlot'
import WinLossPanel from '@/components/stats/charts/WinLossPanel'
import RollingFormChart from '@/components/stats/charts/RollingFormChart'
import CollapsiblePanel from '@/components/stats/CollapsiblePanel'
import WagonWheel from '@/components/analytics/charts/WagonWheel'
import LengthHeatmap from '@/components/analytics/charts/LengthHeatmap'
import ShotTypeBreakdown from '@/components/analytics/charts/ShotTypeBreakdown'
import QualityScorePanel from '@/components/analytics/charts/QualityScorePanel'

// ── Types ─────────────────────────────────────────────────────────────────────

interface PlayerInfo {
  id: string
  display_name: string
  nickname: string | null
  batting_style: string | null
  bowling_style: string | null
  is_active: boolean
}

interface CareerBatting {
  player_id: string
  player_name: string
  matches: number
  innings: number
  not_outs: number
  total_runs: number
  highest_score: number | null
  fifties: number
  hundreds: number
  ducks: number
  fours: number
  sixes: number
  balls_faced: number
  dismissals: number
  average: number | null
  strike_rate: number | null
}

interface CareerBowling {
  player_id: string
  player_name: string
  matches: number
  legal_balls: number
  runs_conceded: number
  wickets: number
  maidens: number
  best_bowling_wickets: number | null
  best_bowling_runs: number | null
  wides: number
  no_balls: number
  boundaries: number
  economy: number | null
}

interface CareerFielding {
  player_id: string
  player_name: string
  matches: number
  catches: number
  caught_bowled: number
  stumpings: number
  run_outs: number
  total_dismissals: number
}

interface SeasonBowling extends CareerBowling {
  season_id: string
  seasons: { name: string } | null
}

interface SeasonFielding extends CareerFielding {
  season_id: string
  seasons: { name: string } | null
}

interface BowlingInning {
  legal_balls: number | null
  runs_conceded: number | null
  wickets: number | null
  wides: number | null
  no_balls: number | null
  maidens: number | null
  economy: number | null
  opposition_name: string | null
  match_id: string | null
  match_date?: string | null
}

const PHASE_LABEL: Record<string, string> = {
  powerplay: 'Powerplay (overs 1–6)',
  middle: 'Middle (7–15)',
  death: 'Death (16+)',
}

/** Sum the per-(season, category) phase rows into one row per phase, honouring the category pill. */
function foldPhases(rows: any[], category: 'all' | 'senior' | 'junior', keys: string[]): any[] {
  const out = new Map<string, any>()
  for (const r of rows) {
    if (category !== 'all' && r.team_category !== category) continue
    const acc = out.get(r.phase) ?? { phase: r.phase, ...Object.fromEntries(keys.map(k => [k, 0])) }
    for (const k of keys) acc[k] += Number(r[k] ?? 0)
    out.set(r.phase, acc)
  }
  return ['powerplay', 'middle', 'death'].map(ph => out.get(ph)).filter(Boolean)
}

type ProfileTab = 'batting' | 'bowling' | 'fielding' | 'matchups' | 'advanced'

// ── Main Component ────────────────────────────────────────────────────────────

export default function PlayerProfilePage() {
  const { userId } = useSession()
  const params = useParams()
  const playerId = params.id as string

  const [tab, setTab] = useState<ProfileTab>('batting')
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'senior' | 'junior'>('all')
  const [player, setPlayer] = useState<PlayerInfo | null>(null)
  const [careerBatRows, setCareerBatRows] = useState<Array<CareerBatting & { team_category: string }>>([])
  const [careerBowlRows, setCareerBowlRows] = useState<Array<CareerBowling & { team_category: string }>>([])
  const [careerFieldRows, setCareerFieldRows] = useState<Array<CareerFielding & { team_category: string }>>([])
  const [seasonBat, setSeasonBat] = useState<SeasonBatting[]>([])
  const [seasonBowl, setSeasonBowl] = useState<SeasonBowling[]>([])
  const [seasonField, setSeasonField] = useState<SeasonFielding[]>([])
  const [battingLog, setBattingLog] = useState<BattingInning[]>([])
  const [bowlingLog, setBowlingLog] = useState<BowlingInning[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [showAllBat, setShowAllBat] = useState(false)
  const [showAllBowl, setShowAllBowl] = useState(false)

  // Match context + analytics state
  const [batBalls, setBatBalls] = useState<BallPublic[]>([])
  const [matchResultMap, setMatchResultMap] = useState<Record<string, string>>({})
  const [matchOpponentMap, setMatchOpponentMap] = useState<Record<string, string>>({})
  const [matchCategoryMap, setMatchCategoryMap] = useState<Record<string, string>>({})
  const [matchWinMap, setMatchWinMap] = useState<Record<string, boolean>>({})
  const [reliabilityData, setReliabilityData] = useState<any[] | null>(null)

  // Analytics views return nothing when the 'analytics' entitlement is off. Entitlements are readable by signed-in
  // users only, so for anon we show the tabs and let the views answer (empty => neutral message).
  const [analyticsOff, setAnalyticsOff] = useState(false)

  useEffect(() => {
    if (!userId) return // anon cannot read entitlements; the views answer instead
    getEntitlements(createBrowserDb())
      .then(e => { if (!hasFeature(e, 'analytics')) setAnalyticsOff(true) })
      .catch(() => {})
  }, [userId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- leave a tab that the club does not have
    if (analyticsOff && (tab === 'matchups' || tab === 'advanced')) setTab('batting')
  }, [analyticsOff, tab])

  // Wave 4 state — matchups + advanced (lazy, loaded once per player)
  const [matchupBatterRows, setMatchupBatterRows] = useState<any[]>([])
  const [matchupBowlerRows, setMatchupBowlerRows] = useState<any[]>([])
  const [dismissalRows, setDismissalRows] = useState<any[]>([])
  const [wave4Loaded, setWave4Loaded] = useState(false)
  const [phaseBatRowsAll, setPhaseBatRowsAll] = useState<any[]>([])
  const [phaseBowlRowsAll, setPhaseBowlRowsAll] = useState<any[]>([])
  const [intentRows, setIntentRows] = useState<any[]>([])
  const [wicketRows, setWicketRows] = useState<any[]>([])
  const [consistencyRows, setConsistencyRows] = useState<any[]>([])
  const [impactRows, setImpactRows] = useState<any[]>([])

  useEffect(() => {
    if (!playerId || wave4Loaded) return
    if (tab !== 'matchups' && tab !== 'advanced') return

    async function loadWave4() {
      const db = createBrowserDb()
      const safe = <T,>(p: Promise<T[]>) => p.catch(() => [] as T[])
      const [asBatter, asBowler, dismissals, ballsList] = await Promise.all([
        safe(matchups(db, { playerId })),
        Promise.resolve([] as any[]),
        safe(dismissalAnalysis(db, { playerId })),
        // Ball-level charts (wagon wheel, pitch map...) read this player's most recent matches only, per match.
        (async () => {
          try {
            const recent = [...new Set(battingLog.map(i => i.match_id).filter((x): x is string => !!x))].slice(0, 10)
            return await getPlayerBattingBalls(db, playerId, recent)
          } catch { return [] as BallPublic[] }
        })(),
      ])
      setMatchupBatterRows((asBatter as any[]).filter(r => r.batter_player_id === playerId)
        .map(r => ({ ...r, boundary_pct: r.balls > 0 ? (r.boundaries / r.balls) * 100 : null }))
        .sort((a, b) => b.balls - a.balls))
      setMatchupBowlerRows((asBatter as any[]).filter(r => r.bowler_player_id === playerId)
        .map(r => ({ ...r, boundary_pct: r.balls > 0 ? (r.boundaries / r.balls) * 100 : null }))
        .sort((a, b) => b.balls - a.balls))
      void asBowler
      const merged = new Map<string, number>()
      for (const d of dismissals as any[]) merged.set(d.dismissal_type, (merged.get(d.dismissal_type) ?? 0) + d.dismissal_count)
      setDismissalRows([...merged].map(([dismissal_type, dismissal_count]) => ({ dismissal_type, dismissal_count }))
        .sort((a, b) => b.dismissal_count - a.dismissal_count))
      setBatBalls(ballsList)
      setWave4Loaded(true)
    }

    loadWave4()
  }, [playerId, tab, wave4Loaded, battingLog])

  useEffect(() => {
    if (!playerId) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset before the async reload
    setLoading(true)
    setNotFound(false)

    async function load() {
      const db = createBrowserDb()
      const safe = <T,>(p: Promise<T[]>) => p.catch(() => [] as T[])
      const [
        playerRow,
        careerBatRes,
        careerBowlRes,
        careerFieldRes,
        seasonBatRes,
        seasonBowlRes,
        seasonFieldRes,
        innings,
        reliabilityRes,
        phaseBat,
        phaseBowl,
        intent,
        wickets,
        consistency,
        impact,
        seasons,
      ] = await Promise.all([
        getSquadPlayer(db, playerId).catch(() => null),
        careerBatting(db, { playerId }),
        careerBowling(db, { playerId }),
        careerFielding(db, { playerId }),
        seasonBatting(db, { playerId }),
        seasonBowling(db, { playerId }),
        seasonFielding(db, { playerId }),
        playerInnings(db, playerId),
        // availability reliability is readable by signed-in users only
        userId ? safe(playerReliability(db, { playerId })) : Promise.resolve([] as any[]),
        safe(phaseBatting(db, { playerId })),
        safe(phaseBowling(db, { playerId })),
        safe(scoringIntent(db, { playerId })),
        safe(bowlerWicketBreakdown(db, { playerId })),
        safe(bowlerOverConsistency(db, { playerId })),
        safe(fieldingMatchImpact(db, { playerId })),
        safe(listSeasons(db)),
      ])

      if (!playerRow) {
        setNotFound(true)
        setLoading(false)
        return
      }

      const seasonName = new Map(seasons.map(s => [s.id, s.name]))
      const withSeason = <T extends { season_id: string }>(rows: T[]) =>
        rows.map(r => ({ ...r, seasons: { name: seasonName.get(r.season_id) ?? '' } }))

      setPlayer({
        id: playerRow.id as string,
        display_name: playerRow.display_name ?? 'Player',
        nickname: innings.batting.find(i => i.nickname)?.nickname ?? null,
        batting_style: playerRow.batting_style,
        bowling_style: playerRow.bowling_style,
        is_active: playerRow.is_active ?? false,
      })
      setCareerBatRows(careerBatRes as unknown as Array<CareerBatting & { team_category: string }>)
      setCareerBowlRows(careerBowlRes as unknown as Array<CareerBowling & { team_category: string }>)
      setCareerFieldRows(careerFieldRes as unknown as Array<CareerFielding & { team_category: string }>)
      setSeasonBat(withSeason(seasonBatRes) as unknown as SeasonBatting[])
      setSeasonBowl(withSeason(seasonBowlRes) as unknown as SeasonBowling[])
      setSeasonField(withSeason(seasonFieldRes) as unknown as SeasonFielding[])
      setReliabilityData(reliabilityRes.length ? reliabilityRes : null)
      setPhaseBatRowsAll(phaseBat)
      setPhaseBowlRowsAll(phaseBowl)
      setIntentRows(intent)
      setWicketRows(wickets)
      setConsistencyRows(consistency)
      setImpactRows(impact)

      setBattingLog(innings.batting as unknown as BattingInning[])
      setBowlingLog(innings.bowling as unknown as BowlingInning[])

      // Match context (result / opponent / category) for the matches this player appears in
      const allMatchIds = [...new Set([...innings.batting, ...innings.bowling].map(i => i.match_id).filter((x): x is string => !!x))]
      const matchInfo = await listMatchesByIds(db, allMatchIds).catch(() => [])
      const resMap: Record<string, string> = {}
      const oppMatchMap: Record<string, string> = {}
      const catMap: Record<string, string> = {}
      const winMap: Record<string, boolean> = {}
      for (const m of matchInfo) {
        resMap[m.id] = m.result_text ?? ''
        oppMatchMap[m.id] = m.opponent?.canonical_name ?? 'Unknown'
        catMap[m.id] = m.competition?.category ?? 'senior'
        winMap[m.id] = m.result_type === 'win' && m.winning_side === m.our_team_side
      }
      setMatchResultMap(resMap)
      setMatchOpponentMap(oppMatchMap)
      setMatchCategoryMap(catMap)
      setMatchWinMap(winMap)

      setLoading(false)
    }

    load()
  }, [playerId, userId])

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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- default to the tab that has data
    if (!loading && !careerBat && careerBowl) setTab('bowling')
  }, [loading, careerBat, careerBowl])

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
      { label: 'Dot balls', key: 'dots', color: '#ef4444' },
      { label: 'Singles',   key: 'singles', color: '#3b82f6' },
      { label: 'Twos',      key: 'twos', color: '#6366f1' },
      { label: 'Threes',    key: 'threes', color: '#8b5cf6' },
      { label: 'Fours',     key: 'fours', color: '#38bdf8' },
      { label: 'Sixes',     key: 'sixes', color: '#fbbf24' },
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
      { label: 'Wins',   color: '#4ade80', ...calc(wins) },
      { label: 'Losses', color: '#f87171', ...calc(losses) },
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
      { label: 'Top Order (1-3)', count: t.top, color: '#38bdf8' },
      { label: 'Middle (4-7)', count: t.middle, color: '#3b82f6' },
      { label: 'Tail (8-11)', count: t.tail, color: '#6366f1' },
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
      { label: 'Wins',   color: '#4ade80', ...calc(wins) },
      { label: 'Losses', color: '#f87171', ...calc(losses) },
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

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      <style>{`
        .player-profile-page { padding-top: var(--nav-h); min-height: 100vh; }

        /* ── BACK LINK ── */
        .back-link {
          display: inline-flex; align-items: center; gap: 6px;
          font-family: 'Outfit', sans-serif; font-size: 13px; font-weight: 600;
          color: rgba(147,197,253,0.5); text-decoration: none;
          margin-bottom: 18px; transition: color 0.15s;
        }
        .back-link:hover { color: #60a5fa; }

        /* ── PLAYER HERO ── */
        .player-meta {
          display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
          margin-top: 14px;
        }
        .player-nickname {
          font-family: 'Outfit', sans-serif; font-size: 16px;
          color: rgba(147,197,253,0.55); margin-top: 4px;
        }
        .player-style-badge {
          display: inline-flex; align-items: center;
          padding: 4px 12px; border-radius: 20px;
          border: 1px solid rgba(59,130,246,0.2);
          background: rgba(37,99,235,0.1);
          font-family: 'Outfit', sans-serif; font-size: 11px; font-weight: 600;
          color: rgba(147,197,253,0.7); white-space: nowrap;
        }
        .active-badge {
          padding: 3px 10px; border-radius: 5px; font-size: 10px; font-weight: 700;
          font-family: 'Syne', sans-serif; letter-spacing: 0.1em; text-transform: uppercase;
          background: rgba(34,197,94,0.12); color: #4ade80; border: 1px solid rgba(34,197,94,0.25);
        }
        .inactive-badge {
          padding: 3px 10px; border-radius: 5px; font-size: 10px; font-weight: 700;
          font-family: 'Syne', sans-serif; letter-spacing: 0.1em; text-transform: uppercase;
          background: rgba(239,68,68,0.1); color: #fca5a5; border: 1px solid rgba(239,68,68,0.2);
        }

        /* ── TABS ── */
        .profile-tabs {
          display: flex; gap: 0;
          border-bottom: 1px solid rgba(59,130,246,0.12);
          margin: 32px 0 28px;
          overflow-x: auto; overflow-y: hidden;
          -webkit-overflow-scrolling: touch;
          scrollbar-width: none;
          mask-image: linear-gradient(to right, black calc(100% - 56px), transparent 100%);
          -webkit-mask-image: linear-gradient(to right, black calc(100% - 56px), transparent 100%);
        }
        .profile-tabs::-webkit-scrollbar { display: none; }
        .profile-tab {
          padding: 14px 28px;
          font-family: 'Syne', sans-serif; font-size: 15px; font-weight: 800;
          color: rgba(147,197,253,0.4);
          border: none; background: none; cursor: pointer;
          border-bottom: 2px solid transparent; margin-bottom: -1px;
          transition: color 0.15s, border-color 0.15s;
          display: flex; align-items: center; gap: 8px;
          letter-spacing: -0.01em; touch-action: manipulation;
          flex-shrink: 0; white-space: nowrap;
        }
        .profile-tab:hover { color: rgba(147,197,253,0.75); }
        .profile-tab.active { color: #60a5fa; border-bottom-color: #3b82f6; }
        .profile-tab-icon {
          width: 26px; height: 26px; border-radius: 7px;
          background: rgba(37,99,235,0.12); border: 1px solid rgba(59,130,246,0.2);
          display: flex; align-items: center; justify-content: center; font-size: 13px;
        }
        .profile-tab.active .profile-tab-icon {
          background: rgba(37,99,235,0.25); border-color: rgba(59,130,246,0.4);
        }

        /* ── CAREER CARDS ── */
        .career-cards {
          display: grid; grid-template-columns: repeat(2, 1fr);
          gap: 12px; margin-bottom: 14px;
        }
        .career-cards-secondary {
          display: grid; grid-template-columns: repeat(2, 1fr);
          gap: 12px; margin-bottom: 28px;
        }
        @media (min-width: 640px) {
          .career-cards, .career-cards-secondary { grid-template-columns: repeat(4, 1fr); }
        }
        .career-card {
          background: rgba(5,18,42,0.6); border: 1px solid rgba(59,130,246,0.1);
          border-radius: 10px; padding: 18px 14px; text-align: center; position: relative;
        }
        .career-card::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
          background: linear-gradient(90deg, transparent, rgba(59,130,246,0.25), transparent);
        }
        .career-card.highlight-card::before {
          background: linear-gradient(90deg, transparent, rgba(56,189,248,0.35), transparent);
        }
        .career-card-val {
          font-family: 'Syne', sans-serif; font-size: 30px; font-weight: 800;
          color: #60a5fa; line-height: 1; margin-bottom: 7px;
        }
        .career-card-val.sky { color: #38bdf8; }
        .career-card-val.sm { font-size: 22px; }
        .career-card-lbl {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.18em; text-transform: uppercase;
          color: rgba(147,197,253,0.35);
        }

        /* ── PANELS ── */
        .profile-panel {
          background: rgba(5,18,42,0.7); border: 1px solid rgba(59,130,246,0.12);
          border-radius: 14px; overflow: hidden; position: relative; margin-bottom: 24px;
        }
        .profile-panel::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
          background: linear-gradient(90deg, transparent, rgba(59,130,246,0.4), transparent);
        }
        .panel-header {
          padding: 16px 22px; border-bottom: 1px solid rgba(59,130,246,0.1);
        }
        .panel-title {
          font-family: 'Syne', sans-serif; font-size: 14px; font-weight: 800;
          color: #e2eeff; letter-spacing: -0.01em;
        }

        /* ── TABLES ── */
        .table-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
        .season-table {
          width: 100%; border-collapse: collapse; font-size: 13px;
        }
        .season-table th {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.16em; text-transform: uppercase;
          color: rgba(147,197,253,0.4); text-align: right;
          padding: 10px 14px; border-bottom: 1px solid rgba(59,130,246,0.1);
          white-space: nowrap;
        }
        .season-table th:first-child { text-align: left; }
        .season-table td {
          padding: 10px 14px; border-bottom: 1px solid rgba(59,130,246,0.06);
          font-family: 'Outfit', sans-serif; color: rgba(147,197,253,0.65);
          text-align: right; white-space: nowrap; vertical-align: middle;
        }
        .season-table td:first-child {
          text-align: left; font-family: 'Syne', sans-serif; font-weight: 700;
          font-size: 12px; color: #e2eeff;
        }
        .season-table tbody tr:last-child td { border-bottom: none; }
        .season-table tbody tr:hover { background: rgba(37,99,235,0.04); }
        .key-val {
          font-family: 'Syne', sans-serif; font-size: 14px; font-weight: 800; color: #60a5fa;
        }

        /* ── INNINGS TABLE ── */
        .innings-table th { font-size: 8px; padding: 8px 12px; }
        .innings-table td { padding: 8px 12px; font-size: 12px; }
        .innings-table td:first-child { font-size: 11px; }
        .dismissal-chip {
          display: inline-block; padding: 2px 7px; border-radius: 4px;
          font-size: 10px; font-weight: 700; font-family: 'Syne', sans-serif;
          background: rgba(37,99,235,0.1); color: rgba(147,197,253,0.7);
          border: 1px solid rgba(59,130,246,0.15); white-space: nowrap;
        }
        .dismissal-chip.not-out {
          background: rgba(34,197,94,0.08); color: #4ade80;
          border-color: rgba(34,197,94,0.2);
        }
        .show-all-btn {
          display: block; width: 100%; padding: 12px;
          font-family: 'Outfit', sans-serif; font-size: 12px; font-weight: 600;
          color: rgba(147,197,253,0.5); background: none;
          border: none; border-top: 1px solid rgba(59,130,246,0.08);
          cursor: pointer; transition: color 0.15s; text-align: center;
        }
        .show-all-btn:hover { color: #60a5fa; background: rgba(37,99,235,0.04); }

        /* ── BAR CHART ── */
        .bar-chart { padding: 16px 22px; display: flex; flex-direction: column; gap: 12px; }
        .bar-row { display: flex; align-items: center; gap: 12px; }
        .bar-label {
          font-family: 'Outfit', sans-serif; font-size: 12px; font-weight: 600;
          color: rgba(147,197,253,0.65); min-width: 110px; flex-shrink: 0;
        }
        .bar-track {
          flex: 1; height: 8px; background: rgba(37,99,235,0.1);
          border-radius: 4px; overflow: hidden; min-width: 60px;
        }
        .bar-fill {
          height: 100%;
          background: linear-gradient(90deg, #2563eb, #38bdf8);
          border-radius: 4px; transition: width 0.5s ease;
        }
        .bar-value {
          font-family: 'Syne', sans-serif; font-size: 12px; font-weight: 700;
          color: #93c5fd; min-width: 54px; text-align: right; flex-shrink: 0;
        }

        /* ── SVG CHART ── */
        .chart-wrap { padding: 16px 22px 12px; }
        .chart-label-top {
          font-family: 'Outfit', sans-serif; font-size: 10px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: rgba(147,197,253,0.35); margin-bottom: 12px;
        }

        /* ── FORM GUIDE ── */
        .form-guide {
          padding: 20px 22px 14px; display: flex; flex-direction: column; gap: 10px;
        }
        .form-guide-bars {
          display: flex; gap: 8px; align-items: flex-end; overflow-x: auto;
          -webkit-overflow-scrolling: touch; padding-bottom: 4px;
        }
        .form-bar-wrap {
          display: flex; flex-direction: column; align-items: center;
          gap: 3px; flex-shrink: 0; min-width: 40px; cursor: default;
        }
        .form-bar-runs {
          font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700;
          color: #93c5fd; white-space: nowrap;
        }
        .form-bar-body {
          width: 28px; border-radius: 3px 3px 0 0; min-height: 4px; transition: opacity 0.15s;
        }
        .form-bar-wrap:hover .form-bar-body { opacity: 0.75; }
        .form-bar-opp {
          font-family: 'Outfit', sans-serif; font-size: 8px;
          color: rgba(147,197,253,0.35); white-space: nowrap; max-width: 42px;
          overflow: hidden; text-overflow: ellipsis; text-align: center;
        }
        .form-legend {
          font-family: 'Outfit', sans-serif; font-size: 10px;
          color: rgba(147,197,253,0.35); display: flex; flex-wrap: wrap; gap: 6px;
        }

        /* ── STAT CHIPS ── */
        .stat-chips {
          display: flex; gap: 10px; flex-wrap: wrap; padding: 16px 22px 20px;
        }
        .stat-chip {
          display: flex; flex-direction: column; align-items: center; gap: 4px;
          padding: 12px 18px; border-radius: 10px;
          background: rgba(37,99,235,0.07); border: 1px solid rgba(59,130,246,0.12);
          min-width: 88px;
        }
        .stat-chip-val {
          font-family: 'Syne', sans-serif; font-size: 22px; font-weight: 800; color: #60a5fa;
        }
        .stat-chip-val.sky { color: #38bdf8; }
        .stat-chip-val.green { color: #4ade80; }
        .stat-chip-val.amber { color: #fbbf24; }
        .stat-chip-val.red { color: #f87171; }
        .stat-chip-lbl {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.12em; text-transform: uppercase;
          color: rgba(147,197,253,0.35); text-align: center; line-height: 1.4;
        }

        /* ── PHASE TABLE ── */
        .phase-wrap { padding: 0; }
        .phase-table { width: 100%; border-collapse: collapse; }
        .phase-table th {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.14em; text-transform: uppercase; color: rgba(147,197,253,0.4);
          text-align: right; padding: 10px 14px; border-bottom: 1px solid rgba(59,130,246,0.1);
        }
        .phase-table th:first-child { text-align: left; }
        .phase-table td {
          padding: 11px 14px; font-family: 'Outfit', sans-serif;
          color: rgba(147,197,253,0.65); text-align: right; font-size: 13px;
          border-bottom: 1px solid rgba(59,130,246,0.06);
        }
        .phase-table td:first-child {
          text-align: left; font-family: 'Syne', sans-serif; font-weight: 700;
          color: #e2eeff; font-size: 12px;
        }
        .phase-table tr:last-child td { border-bottom: none; }

        /* ── OPP TABLE ── */
        .opp-scroll { max-height: 300px; overflow-y: auto; }

        /* ── EMPTY & LOADING ── */
        .empty-profile {
          padding: 48px 20px; text-align: center;
          font-family: 'Outfit', sans-serif; font-size: 14px;
          color: rgba(147,197,253,0.35); line-height: 1.7;
        }
        .profile-loading {
          text-align: center; padding: 80px 0;
          font-family: 'Outfit', sans-serif; font-size: 14px;
          color: rgba(147,197,253,0.35);
        }
        .not-found-box {
          text-align: center; padding: 80px 20px;
          font-family: 'Outfit', sans-serif;
        }
        .not-found-box h2 {
          font-family: 'Syne', sans-serif; font-size: 24px; font-weight: 800;
          color: #e2eeff; margin-bottom: 12px;
        }
        .not-found-box p {
          color: rgba(147,197,253,0.45); font-size: 14px; margin-bottom: 24px;
        }

        /* ── INFO TOOLTIP ── */
        .info-tip-wrap {
          position: relative; display: inline-flex; align-items: center; margin-left: 5px;
          vertical-align: middle;
        }
        .info-tip-icon {
          font-size: 11px; color: rgba(147,197,253,0.35); cursor: help; line-height: 1;
          transition: color 0.15s;
        }
        .info-tip-wrap:hover .info-tip-icon { color: rgba(147,197,253,0.7); }
        .info-tip-box {
          display: none; position: absolute; bottom: calc(100% + 8px); left: 50%;
          transform: translateX(-50%); width: 210px; padding: 8px 12px;
          background: rgba(5,18,42,0.97); border: 1px solid rgba(59,130,246,0.3);
          border-radius: 8px; font-size: 11px; font-family: 'Outfit', sans-serif;
          color: rgba(147,197,253,0.65); font-weight: 400; line-height: 1.5;
          white-space: normal; z-index: 300; pointer-events: none;
          box-shadow: 0 8px 24px rgba(0,0,0,0.4);
        }
        .info-tip-wrap:hover .info-tip-box { display: block; }

        /* ── INSIGHTS PANEL ── */
        .insights-panel {
          background: rgba(5,18,42,0.7); border: 1px solid rgba(59,130,246,0.15);
          border-radius: 14px; overflow: hidden; position: relative; margin-bottom: 28px;
        }
        .insights-panel::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
          background: linear-gradient(90deg, transparent, rgba(56,189,248,0.4), transparent);
        }
        .insights-header {
          padding: 14px 22px 12px; border-bottom: 1px solid rgba(59,130,246,0.1);
          display: flex; align-items: center; justify-content: space-between;
        }
        .insights-title {
          font-family: 'Syne', sans-serif; font-size: 13px; font-weight: 800;
          color: #38bdf8; letter-spacing: 0.05em; text-transform: uppercase;
        }
        .insights-metrics {
          display: grid; grid-template-columns: repeat(3, 1fr);
          gap: 0; padding: 0;
        }
        .insights-metric {
          padding: 18px 22px; border-right: 1px solid rgba(59,130,246,0.08);
        }
        .insights-metric:last-child { border-right: none; }
        .insights-metric-label {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.16em; text-transform: uppercase;
          color: rgba(147,197,253,0.35); display: flex; align-items: center; gap: 4px;
          margin-bottom: 8px;
        }
        .insights-metric-val {
          font-family: 'Syne', sans-serif; font-size: 26px; font-weight: 800;
          color: #38bdf8; line-height: 1; margin-bottom: 6px;
        }
        .insights-metric-val.blue { color: #60a5fa; }
        .insights-metric-val.green { color: #4ade80; }
        .insights-sub-chips {
          display: flex; gap: 8px; flex-wrap: wrap; margin-top: 6px;
        }
        .insights-sub-chip {
          display: flex; align-items: center; gap: 5px;
          padding: 3px 9px; border-radius: 6px;
          background: rgba(37,99,235,0.1); border: 1px solid rgba(59,130,246,0.15);
          font-family: 'Outfit', sans-serif; font-size: 10px; color: rgba(147,197,253,0.55);
        }
        .insights-sub-chip-val { font-weight: 700; color: rgba(147,197,253,0.8); }
        @media (max-width: 768px) {
          .insights-metrics { grid-template-columns: 1fr; }
          .insights-metric { border-right: none; border-bottom: 1px solid rgba(59,130,246,0.08); }
          .insights-metric:last-child { border-bottom: none; }
        }

        /* ── CATEGORY PILLS ── */
        .category-pills {
          display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 24px;
        }
        .category-pill {
          padding: 6px 16px; border-radius: 20px; font-size: 12px; font-weight: 700;
          font-family: 'Syne', sans-serif; letter-spacing: 0.06em; text-transform: uppercase;
          border: 1px solid rgba(59,130,246,0.2); background: rgba(37,99,235,0.08);
          color: rgba(147,197,253,0.5); cursor: pointer; transition: all 0.15s;
        }
        .category-pill:hover { background: rgba(37,99,235,0.18); color: rgba(147,197,253,0.8); }
        .category-pill.active {
          background: rgba(37,99,235,0.3); border-color: rgba(59,130,246,0.5);
          color: #93c5fd;
        }

        /* ── RESPONSIVE ── */
        @media (max-width: 768px) {
          .profile-tab { padding: 12px 16px; font-size: 14px; }
          .career-card-val { font-size: 24px; }
          .career-card-val.sm { font-size: 18px; }
          .bar-label { min-width: 80px; font-size: 11px; }
          .stat-chips { gap: 8px; }
          .stat-chip { min-width: 72px; padding: 10px 12px; }
          .stat-chip-val { font-size: 18px; }
        }
        @media (max-width: 480px) {
          .career-cards,
          .career-cards-secondary { gap: 8px; }
          .career-card { padding: 14px 10px; }
          .career-card-val { font-size: 20px; }
          .career-card-val.sm { font-size: 16px; }
          .profile-tab { padding: 10px 12px; font-size: 13px; }
          .bar-label { min-width: 66px; }
        }
      `}</style>

      <div className="player-profile-page">

        {/* Hero */}
        <div className="page-hero">
          <div className="container">
            <Link href="/stats" className="back-link">← Back to Stats</Link>
            <div className="section-label">Player Profile</div>
            {loading ? (
              <h1 style={{ color: 'rgba(147,197,253,0.3)' }}>Loading…</h1>
            ) : notFound ? (
              <h1 style={{ color: 'rgba(147,197,253,0.3)' }}>Player Not Found</h1>
            ) : player ? (
              <>
                <h1>{player.display_name}</h1>
                {player.nickname && (
                  <div className="player-nickname">&ldquo;{player.nickname}&rdquo;</div>
                )}
                <div className="player-meta">
                  {player.batting_style && (
                    <span className="player-style-badge">🏏 {player.batting_style}</span>
                  )}
                  {player.bowling_style && (
                    <span className="player-style-badge">⚾ {player.bowling_style}</span>
                  )}
                  <span className={player.is_active ? 'active-badge' : 'inactive-badge'}>
                    {player.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </>
            ) : null}
          </div>
        </div>

        {loading ? (
          <div className="profile-loading">Loading player stats…</div>
        ) : notFound ? (
          <div className="container">
            <div className="not-found-box">
              <h2>Player Not Found</h2>
              <p>No player exists with this ID.</p>
              <Link href="/stats" className="btn btn-outline">← Back to Stats</Link>
            </div>
          </div>
        ) : (
          <div className="container" style={{ paddingBottom: 80 }}>

            {/* ── GENERAL INSIGHTS (always visible) ── */}
            {(playerImpactScore || reliabilityIndex || matchInfluenceScore) && (
              <div className="insights-panel">
                <div className="insights-header">
                  <span className="insights-title">Player Insights</span>
                </div>
                <div className="insights-metrics">
                  {/* Player Impact Score */}
                  <div className="insights-metric">
                    <div className="insights-metric-label">
                      Player Impact Score
                      <InfoTooltip text="Per-match composite: batting runs × 0.4 + wickets×10 × 0.4 + dismissals×5 × 0.2." />
                    </div>
                    <div className="insights-metric-val">{playerImpactScore ?? '—'}</div>
                    <div className="insights-sub-chips">
                      {careerBat && (
                        <span className="insights-sub-chip">
                          <span>Bat</span>
                          <span className="insights-sub-chip-val">
                            {(Number(careerBat.total_runs) / Math.max(Number(careerBat.matches), 1)).toFixed(1)}
                          </span>
                        </span>
                      )}
                      {careerBowl && (
                        <span className="insights-sub-chip">
                          <span>Bowl</span>
                          <span className="insights-sub-chip-val">
                            {((Number(careerBowl.wickets) * 10) / Math.max(Number(careerBowl.matches), 1)).toFixed(1)}
                          </span>
                        </span>
                      )}
                      {careerField && (
                        <span className="insights-sub-chip">
                          <span>Field</span>
                          <span className="insights-sub-chip-val">
                            {((Number(careerField.total_dismissals) * 5) / Math.max(Number(careerField.matches), 1)).toFixed(1)}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                  {/* Reliability Index */}
                  <div className="insights-metric">
                    <div className="insights-metric-label">
                      Reliability Index
                      <InfoTooltip text="Availability rate × commitment rate × batting consistency (1 − σ/μ)." />
                    </div>
                    <div className={`insights-metric-val${reliabilityIndex != null ? ' blue' : ''}`}>
                      {reliabilityIndex != null ? `${reliabilityIndex}%` : '—'}
                    </div>
                    {reliabilityData?.length ? (() => {
                      const totalSel = reliabilityData.reduce((s: number, r: any) => s + Number(r.times_selected ?? 0), 0)
                      const wFn = (r: any) => Number(r.times_selected ?? 0) || 1
                      const sumW = totalSel || reliabilityData.length
                      const avgAvail = reliabilityData.reduce((s: number, r: any) => s + Number(r.availability_rate ?? 0) * wFn(r), 0) / sumW
                      const avgCommit = reliabilityData.reduce((s: number, r: any) => s + Math.max(0, Number(r.commitment_rate ?? 0)) * wFn(r), 0) / sumW
                      return (
                        <div className="insights-sub-chips">
                          <span className="insights-sub-chip">
                            <span>Avail</span>
                            <span className="insights-sub-chip-val">{avgAvail.toFixed(0)}%</span>
                          </span>
                          <span className="insights-sub-chip">
                            <span>Commit</span>
                            <span className="insights-sub-chip-val">{Math.max(0, avgCommit).toFixed(0)}%</span>
                          </span>
                        </div>
                      )
                    })() : (
                      <div style={{ fontSize: 10, color: 'rgba(147,197,253,0.3)', marginTop: 6, fontFamily: 'Outfit,sans-serif' }}>
                        No availability data
                      </div>
                    )}
                  </div>
                  {/* Match Influence Score */}
                  <div className="insights-metric">
                    <div className="insights-metric-label">
                      Match Influence Score
                      <InfoTooltip text="(Career wickets + runs in final 25% of overs) ÷ matches played." />
                    </div>
                    <div className="insights-metric-val green">{matchInfluenceScore ?? '—'}</div>
                  </div>
                </div>
              </div>
            )}

            {/* Tabs */}
            <div className="profile-tabs">
              <button
                className={`profile-tab${tab === 'batting' ? ' active' : ''}`}
                onClick={() => setTab('batting')}
              >
                <span className="profile-tab-icon">🏏</span> Batting
              </button>
              <button
                className={`profile-tab${tab === 'bowling' ? ' active' : ''}`}
                onClick={() => setTab('bowling')}
              >
                <span className="profile-tab-icon">⚾</span> Bowling
              </button>
              <button
                className={`profile-tab${tab === 'fielding' ? ' active' : ''}`}
                onClick={() => setTab('fielding')}
              >
                <span className="profile-tab-icon">🧤</span> Fielding
              </button>
              {!analyticsOff && (
                <button
                  className={`profile-tab${tab === 'matchups' ? ' active' : ''}`}
                  onClick={() => setTab('matchups')}
                >
                  <span className="profile-tab-icon">⚔</span> Matchups
                </button>
              )}
              {!analyticsOff && (
                <button
                  className={`profile-tab${tab === 'advanced' ? ' active' : ''}`}
                  onClick={() => setTab('advanced')}
                >
                  <span className="profile-tab-icon">📊</span> Advanced
                </button>
              )}
            </div>

            {/* Category pills — only shown when player has both senior and junior data */}
            {hasMultipleCategories && (
              <div className="category-pills">
                <button
                  className={`category-pill${categoryFilter === 'all' ? ' active' : ''}`}
                  onClick={() => setCategoryFilter('all')}
                >All</button>
                {availableCategories.includes('senior') && (
                  <button
                    className={`category-pill${categoryFilter === 'senior' ? ' active' : ''}`}
                    onClick={() => setCategoryFilter('senior')}
                  >Senior</button>
                )}
                {availableCategories.includes('junior') && (
                  <button
                    className={`category-pill${categoryFilter === 'junior' ? ' active' : ''}`}
                    onClick={() => setCategoryFilter('junior')}
                  >Junior</button>
                )}
              </div>
            )}

            {/* ── BATTING TAB ── */}
            {tab === 'batting' && (
              <>
                {!careerBat ? (
                  <div className="empty-profile">No batting data recorded yet.</div>
                ) : (
                  <>
                    {/* Primary career cards */}
                    <div className="career-cards">
                      <div className="career-card highlight-card">
                        <div className="career-card-val sky">{fmt(careerBat.total_runs, 0)}</div>
                        <div className="career-card-lbl">Career Runs<InfoTooltip text="Total runs scored across all innings." /></div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val">{fmt(careerBat.average)}</div>
                        <div className="career-card-lbl">Average<InfoTooltip text="Runs per dismissal. Not Out innings are excluded from the denominator." /></div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val">{fmt(careerBat.strike_rate)}</div>
                        <div className="career-card-lbl">Strike Rate<InfoTooltip text="Runs scored per 100 balls faced." /></div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val">{fmt(careerBat.highest_score, 0)}</div>
                        <div className="career-card-lbl">High Score</div>
                      </div>
                    </div>

                    {/* Secondary career cards */}
                    <div className="career-cards-secondary">
                      <div className="career-card">
                        <div className="career-card-val sm">{fmt(careerBat.fifties, 0)}</div>
                        <div className="career-card-lbl">Half Centuries</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val sm">{fmt(careerBat.hundreds, 0)}</div>
                        <div className="career-card-lbl">Centuries</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val sm">{fmt(careerBat.ducks, 0)}</div>
                        <div className="career-card-lbl">Ducks</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val sm">{fmt(careerBat.balls_faced, 0)}</div>
                        <div className="career-card-lbl">Balls Faced</div>
                      </div>
                    </div>

                    {/* Batting Metrics chips */}
                    <CollapsiblePanel title="Batting Metrics">
                      <div className="stat-chips">
                        {boundaryRate != null && (
                          <div className="stat-chip">
                            <div className="stat-chip-val sky">{boundaryRate}%</div>
                            <div className="stat-chip-lbl">Boundary Rate<InfoTooltip text="Percentage of total runs scored from fours and sixes." /></div>
                          </div>
                        )}
                        {careerBat && (() => {
                          const bdries = (Number(careerBat.fours) || 0) + (Number(careerBat.sixes) || 0)
                          const bpb = bdries > 0 && careerBat.balls_faced > 0
                            ? (careerBat.balls_faced / bdries).toFixed(1)
                            : null
                          return bpb ? (
                            <div className="stat-chip">
                              <div className="stat-chip-val">{bpb}</div>
                              <div className="stat-chip-lbl">Balls / Bdry<InfoTooltip text="Balls faced per boundary hit. Lower = more attacking." /></div>
                            </div>
                          ) : null
                        })()}
                        {consistencyScore != null && (
                          <div className="stat-chip">
                            <div className="stat-chip-val green">{consistencyScore}%</div>
                            <div className="stat-chip-lbl">Consistency<InfoTooltip text="Percentage of innings where runs scored ≥ your career average." /></div>
                          </div>
                        )}
                        {conversionRate != null && (
                          <div className="stat-chip">
                            <div className="stat-chip-val amber">{conversionRate}%</div>
                            <div className="stat-chip-lbl">50→100 Conv.<InfoTooltip text="Percentage of half-centuries converted into centuries." /></div>
                          </div>
                        )}
                        {batDotPct != null && (
                          <div className="stat-chip">
                            <div className={`stat-chip-val${batDotPct > 50 ? ' red' : ''}`}>{batDotPct}%</div>
                            <div className="stat-chip-lbl">Dot Ball %<InfoTooltip text="Percentage of legal balls faced where no runs were scored." /></div>
                          </div>
                        )}
                        {strikeRotationRate != null && (
                          <div className="stat-chip">
                            <div className="stat-chip-val">{strikeRotationRate}%</div>
                            <div className="stat-chip-lbl">Strike Rotation<InfoTooltip text="Percentage of balls where 1 or 2 runs were scored — measures intent to rotate strike." /></div>
                          </div>
                        )}
                        {scoringFrequency != null && (
                          <div className="stat-chip">
                            <div className="stat-chip-val sky">{scoringFrequency}%</div>
                            <div className="stat-chip-lbl">Scoring Freq<InfoTooltip text="Percentage of legal balls where at least 1 run was scored off the bat." /></div>
                          </div>
                        )}
                        {clutchScoringIndex != null && (
                          <div className="stat-chip">
                            <div className="stat-chip-val amber">{clutchScoringIndex}</div>
                            <div className="stat-chip-lbl">Clutch SR<InfoTooltip text="Strike rate in the final 25% of each innings — measures impact at the death." /></div>
                          </div>
                        )}
                      </div>
                    </CollapsiblePanel>

                    {/* Recent Form */}
                    {filteredBattingLog.length > 0 && (
                      <CollapsiblePanel title="Recent Form" defaultOpen>
                        <FormGuide innings={filteredBattingLog} average={careerBat?.average ?? null} />
                      </CollapsiblePanel>
                    )}

                    {/* Rolling Form (8-innings moving average) */}
                    {filteredBattingLog.length >= 8 && (
                      <CollapsiblePanel title="Rolling Form">
                        <RollingFormChart innings={filteredBattingLog} />
                      </CollapsiblePanel>
                    )}

                    {/* Season-by-season table */}
                    {filteredSeasonBat.length > 0 && (
                      <CollapsiblePanel title="Season by Season" defaultOpen>
                        <div className="table-scroll">
                          <table className="season-table">
                            <thead>
                              <tr>
                                <th>Season</th>
                                {hasMultipleCategories && categoryFilter === 'all' && <th>Cat</th>}
                                <th>M</th><th>Inn</th><th>NO</th>
                                <th>Runs</th><th>HS</th><th>Avg</th><th>SR</th>
                                <th>50s</th><th>100s</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredSeasonBat.map(s => (
                                <tr key={`${s.season_id}_${(s as any).team_category}`}>
                                  <td>{s.seasons?.name ?? s.season_id}</td>
                                  {hasMultipleCategories && categoryFilter === 'all' && (
                                    <td style={{ textTransform: 'capitalize', fontSize: 11, color: 'rgba(147,197,253,0.4)' }}>
                                      {(s as any).team_category?.slice(0, 3) ?? '—'}
                                    </td>
                                  )}
                                  <td>{fmt(s.matches, 0)}</td>
                                  <td>{fmt(s.innings, 0)}</td>
                                  <td>{fmt(s.not_outs, 0)}</td>
                                  <td><span className="key-val">{fmt(s.total_runs, 0)}</span></td>
                                  <td>{fmt(s.highest_score, 0)}</td>
                                  <td>{fmt(s.average)}</td>
                                  <td>{fmt(s.strike_rate)}</td>
                                  <td>{fmt(s.fifties, 0)}</td>
                                  <td>{fmt(s.hundreds, 0)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </CollapsiblePanel>
                    )}

                    {/* Runs progression chart */}
                    {filteredSeasonBat.length >= 2 && (
                      <CollapsiblePanel title="Runs Progression">
                        <SVGLineChart data={filteredSeasonBat} valueKey="total_runs" label="Runs per season" />
                      </CollapsiblePanel>
                    )}

                    {/* Phase analysis */}
                    {battingPhase.length > 0 && (
                      <CollapsiblePanel title="Batting by Phase">
                        <div className="phase-wrap table-scroll">
                          <table className="phase-table">
                            <thead><tr><th>Phase</th><th>Balls</th><th>Runs</th><th>Wkts Lost</th><th>SR</th></tr></thead>
                            <tbody>
                              {battingPhase.map(ph => (
                                <tr key={ph.label}>
                                  <td>{ph.label}</td><td>{ph.balls}</td>
                                  <td><span className="key-val">{ph.runs}</span></td>
                                  <td>{ph.wickets}</td><td>{ph.sr}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </CollapsiblePanel>
                    )}

                    {/* Scoring profile */}
                    {scoringBreakdown.length > 0 && (
                      <CollapsiblePanel title="Scoring Profile">
                        <ColorBarChart
                          items={scoringBreakdown.map(x => ({ label: `${x.label} (${x.pct}%)`, value: x.count, color: x.color }))}
                          maxVal={Math.max(...scoringBreakdown.map(x => x.count), 1)}
                        />
                      </CollapsiblePanel>
                    )}

                    {/* Batting position chart */}
                    {positionData.length > 0 && (
                      <CollapsiblePanel title="Average Runs by Batting Position">
                        <CSSBarChart
                          items={positionData.map(p => ({
                            label: `No. ${p.position}`,
                            value: Number(p.avg.toFixed(1)),
                            sublabel: `(${p.innings} inn)`,
                          }))}
                          maxVal={Math.max(...positionData.map(p => p.avg), 1)}
                        />
                      </CollapsiblePanel>
                    )}

                    {/* Dismissal breakdown */}
                    {dismissalCounts.length > 0 && (
                      <CollapsiblePanel title="How Dismissed">
                        <CSSBarChart
                          items={dismissalCounts.map(d => ({ label: d.label, value: d.count }))}
                          maxVal={Math.max(...dismissalCounts.map(d => d.count), 1)}
                        />
                      </CollapsiblePanel>
                    )}

                    {/* Innings profile scatter */}
                    {filteredBattingLog.length >= 3 && (
                      <CollapsiblePanel title="Innings Profile">
                        <div className="chart-wrap">
                          <ScatterPlot innings={filteredBattingLog} />
                        </div>
                      </CollapsiblePanel>
                    )}

                    {/* vs Each Opponent */}
                    {oppPerformance.length > 0 && (
                      <CollapsiblePanel title="vs Each Opponent">
                        <div className="opp-scroll table-scroll">
                          <table className="season-table innings-table">
                            <thead><tr><th style={{ textAlign: 'left' }}>Opponent</th><th>Inn</th><th>Runs</th><th>Avg</th></tr></thead>
                            <tbody>
                              {oppPerformance.map(o => (
                                <tr key={o.opponent}>
                                  <td style={{ textAlign: 'left' }}>{o.opponent}</td>
                                  <td>{o.innings}</td>
                                  <td><span className="key-val">{o.runs}</span></td>
                                  <td>{o.avg}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </CollapsiblePanel>
                    )}

                    {/* Batting by Result */}
                    <CollapsiblePanel title="Batting by Result">
                      <WinLossPanel rows={batWinLoss} statCols={[{ key: 'avg', label: 'Avg' }, { key: 'sr', label: 'SR' }]} />
                    </CollapsiblePanel>

                    {/* Innings log */}
                    {filteredBattingLog.length > 0 && (
                      <CollapsiblePanel title="Innings Log">
                        <div className="table-scroll">
                          <table className="season-table innings-table">
                            <thead>
                              <tr>
                                <th style={{ textAlign: 'left' }}>Date</th>
                                <th style={{ textAlign: 'left' }}>vs</th>
                                <th>Pos</th>
                                <th>Runs</th>
                                <th>Balls</th>
                                <th>SR</th>
                                <th>4s</th>
                                <th>6s</th>
                                <th>How Out</th>
                              </tr>
                            </thead>
                            <tbody>
                              {visibleBatLog.map((inn, i) => (
                                <tr key={i}>
                                  <td style={{ textAlign: 'left' }}>{formatDate(inn.match_date)}</td>
                                  <td style={{ textAlign: 'left', color: 'rgba(147,197,253,0.55)' }}>
                                    {inn.opposition_name ?? '—'}
                                  </td>
                                  <td>{inn.actual_batting_position ?? '—'}</td>
                                  <td><span className="key-val">{fmt(inn.runs, 0)}</span></td>
                                  <td>{fmt(inn.balls_faced, 0)}</td>
                                  <td>{fmt(inn.strike_rate)}</td>
                                  <td>{fmt(inn.fours, 0)}</td>
                                  <td>{fmt(inn.sixes, 0)}</td>
                                  <td>
                                    <span className={`dismissal-chip${!inn.dismissal_type ? ' not-out' : ''}`}>
                                      {labelDismissal(inn.dismissal_type)}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {filteredBattingLog.length > 30 && (
                          <button className="show-all-btn" onClick={() => setShowAllBat(v => !v)}>
                            {showAllBat
                              ? `Show less`
                              : `Show all ${filteredBattingLog.length} innings`}
                          </button>
                        )}
                      </CollapsiblePanel>
                    )}
                  </>
                )}
              </>
            )}

            {/* ── BOWLING TAB ── */}
            {tab === 'bowling' && (
              <>
                {!careerBowl ? (
                  <div className="empty-profile">No bowling data recorded yet.</div>
                ) : (
                  <>
                    {/* Primary career cards */}
                    <div className="career-cards">
                      <div className="career-card highlight-card">
                        <div className="career-card-val sky">{fmt(careerBowl.wickets, 0)}</div>
                        <div className="career-card-lbl">Career Wickets</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val">{fmt(careerBowl.economy)}</div>
                        <div className="career-card-lbl">Economy</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val">
                          {bestFigures(careerBowl.best_bowling_wickets, careerBowl.best_bowling_runs)}
                        </div>
                        <div className="career-card-lbl">Best Figures</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val">
                          {bowlingAvgFmt(careerBowl.runs_conceded, careerBowl.wickets)}
                        </div>
                        <div className="career-card-lbl">Average</div>
                      </div>
                    </div>

                    {/* Secondary cards */}
                    <div className="career-cards-secondary">
                      <div className="career-card">
                        <div className="career-card-val sm">{overs(careerBowl.legal_balls)}</div>
                        <div className="career-card-lbl">Overs Bowled</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val sm">{fmt(careerBowl.maidens, 0)}</div>
                        <div className="career-card-lbl">Maidens</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val sm">{fmt(careerBowl.wides, 0)}</div>
                        <div className="career-card-lbl">Wides</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val sm">{fmt(careerBowl.no_balls, 0)}</div>
                        <div className="career-card-lbl">No Balls</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val sm">{fmt(careerBowl.boundaries, 0)}</div>
                        <div className="career-card-lbl">Boundaries</div>
                      </div>
                    </div>

                    {/* Bowling Metrics chips */}
                    <CollapsiblePanel title="Bowling Metrics">
                      <div className="stat-chips">
                        <div className="stat-chip">
                          <div className="stat-chip-val sky">
                            {careerBowl.matches > 0 ? (Number(careerBowl.wickets) / Number(careerBowl.matches)).toFixed(1) : '—'}
                          </div>
                          <div className="stat-chip-lbl">Wkts / Match</div>
                        </div>
                        <div className="stat-chip">
                          <div className="stat-chip-val">
                            {careerBowl.wickets > 0 ? Math.round(Number(careerBowl.legal_balls) / Number(careerBowl.wickets)) : '—'}
                          </div>
                          <div className="stat-chip-lbl">Strike Rate</div>
                        </div>
                        {bowlDotPct != null && (
                          <div className="stat-chip">
                            <div className={`stat-chip-val${bowlDotPct >= 40 ? ' green' : ''}`}>{bowlDotPct}%</div>
                            <div className="stat-chip-lbl">Dot Ball %</div>
                          </div>
                        )}
                        {careerBowl.legal_balls > 0 && (() => {
                          const ovsFloat = Number(careerBowl.legal_balls) / 6
                          return <>
                            <div className="stat-chip">
                              <div className="stat-chip-val">{(Number(careerBowl.wides) / ovsFloat).toFixed(2)}</div>
                              <div className="stat-chip-lbl">Wd / Over</div>
                            </div>
                            <div className="stat-chip">
                              <div className="stat-chip-val">{(Number(careerBowl.no_balls) / ovsFloat).toFixed(2)}</div>
                              <div className="stat-chip-lbl">NB / Over</div>
                            </div>
                            <div className="stat-chip">
                              <div className="stat-chip-val">{(Number(careerBowl.boundaries) / ovsFloat).toFixed(2)}</div>
                              <div className="stat-chip-lbl">Bdry / Over</div>
                            </div>
                          </>
                        })()}
                        {wicketImpactScore != null && (
                          <div className="stat-chip">
                            <div className="stat-chip-val amber">{wicketImpactScore}</div>
                            <div className="stat-chip-lbl">Wicket Impact<InfoTooltip text="Wickets weighted by phase: Early ×1.0, Middle ×1.2, Death ×1.5." /></div>
                          </div>
                        )}
                        {overConsistencyScore != null && (
                          <div className="stat-chip">
                            <div className={`stat-chip-val${overConsistencyScore >= 60 ? ' green' : ''}`}>{overConsistencyScore}%</div>
                            <div className="stat-chip-lbl">Over Consistency<InfoTooltip text="1 − (σ/μ) of runs per over, as a percentage. Higher = more consistent economy." /></div>
                          </div>
                        )}
                        {dotToBoundaryRatio != null && (
                          <div className="stat-chip">
                            <div className="stat-chip-val sky">{dotToBoundaryRatio}</div>
                            <div className="stat-chip-lbl">Dot:Boundary<InfoTooltip text="Ratio of dot balls bowled to boundaries conceded. Higher is better." /></div>
                          </div>
                        )}
                      </div>
                    </CollapsiblePanel>

                    {/* Season table */}
                    {filteredSeasonBowl.length > 0 && (
                      <CollapsiblePanel title="Season by Season" defaultOpen>
                        <div className="table-scroll">
                          <table className="season-table">
                            <thead>
                              <tr>
                                <th>Season</th>
                                {hasMultipleCategories && categoryFilter === 'all' && <th>Cat</th>}
                                <th>M</th><th>O</th><th>Mdns</th>
                                <th>Wkts</th><th>Runs</th><th>Best</th>
                                <th>Avg</th><th>Econ</th>
                                <th>Wd</th><th>NB</th><th>Bdry</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredSeasonBowl.map(s => (
                                <tr key={`${s.season_id}_${(s as any).team_category}`}>
                                  <td>{s.seasons?.name ?? s.season_id}</td>
                                  {hasMultipleCategories && categoryFilter === 'all' && (
                                    <td style={{ textTransform: 'capitalize', fontSize: 11, color: 'rgba(147,197,253,0.4)' }}>
                                      {(s as any).team_category?.slice(0, 3) ?? '—'}
                                    </td>
                                  )}
                                  <td>{fmt(s.matches, 0)}</td>
                                  <td>{overs(s.legal_balls)}</td>
                                  <td>{fmt(s.maidens, 0)}</td>
                                  <td><span className="key-val">{fmt(s.wickets, 0)}</span></td>
                                  <td>{fmt(s.runs_conceded, 0)}</td>
                                  <td>{bestFigures(s.best_bowling_wickets, s.best_bowling_runs)}</td>
                                  <td>{bowlingAvgFmt(s.runs_conceded, s.wickets)}</td>
                                  <td>{fmt(s.economy)}</td>
                                  <td>{fmt(s.wides, 0)}</td>
                                  <td>{fmt(s.no_balls, 0)}</td>
                                  <td>{fmt((s as any).boundaries, 0)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </CollapsiblePanel>
                    )}

                    {/* Bowling phase analysis */}
                    {bowlingPhase.length > 0 && (
                      <CollapsiblePanel title="Bowling by Phase">
                        <div className="phase-wrap table-scroll">
                          <table className="phase-table">
                            <thead><tr><th>Phase</th><th>Balls</th><th>Runs</th><th>Wkts</th><th>Econ</th></tr></thead>
                            <tbody>
                              {bowlingPhase.map(ph => (
                                <tr key={ph.label}>
                                  <td>{ph.label}</td><td>{ph.legalBalls}</td><td>{ph.runs}</td>
                                  <td><span className="key-val">{ph.wickets}</span></td><td>{ph.economy}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </CollapsiblePanel>
                    )}

                    {/* Wicket type breakdown */}
                    {wicketTypes.length > 0 && (
                      <CollapsiblePanel title="Wicket Types">
                        <CSSBarChart
                          items={wicketTypes.map(w => ({ label: w.label, value: w.count }))}
                          maxVal={Math.max(...wicketTypes.map(w => w.count), 1)}
                        />
                      </CollapsiblePanel>
                    )}

                    {/* When Do You Take Wickets */}
                    {wicketOvers.length > 0 && (
                      <CollapsiblePanel title="When Do You Take Wickets?">
                        <ColorBarChart
                          items={wicketOvers.map(w => ({ label: `Over ${w.over}`, value: w.count }))}
                          maxVal={Math.max(...wicketOvers.map(w => w.count), 1)}
                        />
                      </CollapsiblePanel>
                    )}

                    {/* Wicket Quality */}
                    {impactWickets.length > 0 && (
                      <CollapsiblePanel title="Wicket Quality">
                        <ColorBarChart
                          items={impactWickets.map(w => ({ label: w.label, value: w.count, color: w.color }))}
                          maxVal={Math.max(...impactWickets.map(w => w.count), 1)}
                        />
                      </CollapsiblePanel>
                    )}

                    {/* Bowling by Result */}
                    <CollapsiblePanel title="Bowling by Result">
                      <WinLossPanel rows={bowlWinLoss} statCols={[{ key: 'wickets', label: 'Wkts' }, { key: 'economy', label: 'Econ' }]} />
                    </CollapsiblePanel>

                    {/* Bowling innings log */}
                    {filteredBowlingLog.length > 0 && (
                      <CollapsiblePanel title="Bowling Log">
                        <div className="table-scroll">
                          <table className="season-table innings-table">
                            <thead>
                              <tr>
                                <th style={{ textAlign: 'left' }}>Date</th>
                                <th style={{ textAlign: 'left' }}>vs</th>
                                <th>Overs</th>
                                <th>Mdns</th>
                                <th>Wkts</th>
                                <th>Runs</th>
                                <th>Wd</th>
                                <th>NB</th>
                                <th>Econ</th>
                              </tr>
                            </thead>
                            <tbody>
                              {visibleBowlLog.map((inn, i) => (
                                <tr key={i}>
                                  <td style={{ textAlign: 'left' }}>{formatDate(inn.match_date)}</td>
                                  <td style={{ textAlign: 'left', color: 'rgba(147,197,253,0.55)' }}>
                                    {inn.opposition_name ?? '—'}
                                  </td>
                                  <td>{overs(inn.legal_balls)}</td>
                                  <td>{fmt(inn.maidens, 0)}</td>
                                  <td><span className="key-val">{fmt(inn.wickets, 0)}</span></td>
                                  <td>{fmt(inn.runs_conceded, 0)}</td>
                                  <td>{fmt(inn.wides, 0)}</td>
                                  <td>{fmt(inn.no_balls, 0)}</td>
                                  <td>{fmt(inn.economy)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {filteredBowlingLog.length > 30 && (
                          <button className="show-all-btn" onClick={() => setShowAllBowl(v => !v)}>
                            {showAllBowl
                              ? `Show less`
                              : `Show all ${filteredBowlingLog.length} innings`}
                          </button>
                        )}
                      </CollapsiblePanel>
                    )}
                  </>
                )}
              </>
            )}

            {/* ── FIELDING TAB ── */}
            {tab === 'fielding' && (
              <>
                {!careerField ? (
                  <div className="empty-profile">No fielding data recorded yet.</div>
                ) : (
                  <>
                    {/* Career cards */}
                    <div className="career-cards">
                      <div className="career-card highlight-card">
                        <div className="career-card-val sky">{fmt(careerField.total_dismissals, 0)}</div>
                        <div className="career-card-lbl">Total Dismissals</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val">
                          {fmt((careerField.catches ?? 0) + (careerField.caught_bowled ?? 0), 0)}
                        </div>
                        <div className="career-card-lbl">Catches</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val">{fmt(careerField.stumpings, 0)}</div>
                        <div className="career-card-lbl">Stumpings</div>
                      </div>
                      <div className="career-card">
                        <div className="career-card-val">{fmt(careerField.run_outs, 0)}</div>
                        <div className="career-card-lbl">Run Outs</div>
                      </div>
                    </div>

                    {/* Fielding Metrics */}
                    {(fieldingPerMatch != null || matchImpactFrequency != null) && (
                      <CollapsiblePanel title="Fielding Metrics">
                        <div className="stat-chips">
                          {fieldingPerMatch != null && (
                            <div className="stat-chip">
                              <div className="stat-chip-val sky">{fieldingPerMatch}</div>
                              <div className="stat-chip-lbl">Fielding / Match<InfoTooltip text="Average fielding dismissals per match played." /></div>
                            </div>
                          )}
                          {matchImpactFrequency != null && (
                            <div className="stat-chip">
                              <div className={`stat-chip-val${matchImpactFrequency >= 50 ? ' green' : ''}`}>{matchImpactFrequency}%</div>
                              <div className="stat-chip-lbl">Match Impact %<InfoTooltip text="Percentage of matches with at least one fielding contribution." /></div>
                            </div>
                          )}
                        </div>
                      </CollapsiblePanel>
                    )}

                    {/* Season table */}
                    {filteredSeasonField.length > 0 && (
                      <CollapsiblePanel title="Season by Season" defaultOpen>
                        <div className="table-scroll">
                          <table className="season-table">
                            <thead>
                              <tr>
                                <th>Season</th>
                                {hasMultipleCategories && categoryFilter === 'all' && <th>Cat</th>}
                                <th>M</th>
                                <th>Total</th>
                                <th>Ct</th>
                                <th>C&amp;B</th>
                                <th>St</th>
                                <th>RO</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredSeasonField.map(s => (
                                <tr key={`${s.season_id}_${(s as any).team_category}`}>
                                  <td>{s.seasons?.name ?? s.season_id}</td>
                                  {hasMultipleCategories && categoryFilter === 'all' && (
                                    <td style={{ textTransform: 'capitalize', fontSize: 11, color: 'rgba(147,197,253,0.4)' }}>
                                      {(s as any).team_category?.slice(0, 3) ?? '—'}
                                    </td>
                                  )}
                                  <td>{fmt(s.matches, 0)}</td>
                                  <td><span className="key-val">{fmt(s.total_dismissals, 0)}</span></td>
                                  <td>{fmt(s.catches, 0)}</td>
                                  <td>{fmt(s.caught_bowled, 0)}</td>
                                  <td>{fmt(s.stumpings, 0)}</td>
                                  <td>{fmt(s.run_outs, 0)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </CollapsiblePanel>
                    )}
                  </>
                )}
              </>
            )}

            {/* ── MATCHUPS TAB ── */}
            {tab === 'matchups' && (
              <>
                {!wave4Loaded ? (
                  <div className="empty-profile">Loading matchup data…</div>
                ) : (
                  <>
                    {/* Phase Batting */}
                    {phaseBatRows.length > 0 && (
                      <div className="profile-panel">
                        <div className="panel-header"><div className="panel-title">Phase Batting</div></div>
                        <div className="table-scroll">
                          <table className="season-table">
                            <thead>
                              <tr>
                                <th style={{ textAlign: 'left' }}>Phase</th>
                                <th>Balls</th>
                                <th>Runs</th>
                                <th>SR</th>
                                <th>Dots</th>
                                <th>Bdry</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(['powerplay', 'middle', 'death'] as const).map(ph => {
                                const r = phaseBatRows.find((x: any) => x.phase === ph)
                                if (!r) return null
                                return (
                                  <tr key={ph}>
                                    <td style={{ textAlign: 'left', textTransform: 'capitalize' }}>{ph === 'powerplay' ? 'Powerplay' : ph === 'middle' ? 'Middle' : 'Death'}</td>
                                    <td>{fmt(r.balls, 0)}</td>
                                    <td><span className="key-val">{fmt(r.runs, 0)}</span></td>
                                    <td>{fmt(r.strike_rate)}</td>
                                    <td>{fmt(r.dot_balls, 0)}</td>
                                    <td>{fmt(r.boundaries, 0)}</td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Phase Bowling */}
                    {phaseBowlRows.length > 0 && (
                      <div className="profile-panel">
                        <div className="panel-header"><div className="panel-title">Phase Bowling</div></div>
                        <div className="table-scroll">
                          <table className="season-table">
                            <thead>
                              <tr>
                                <th style={{ textAlign: 'left' }}>Phase</th>
                                <th>Balls</th>
                                <th>Runs</th>
                                <th>Wkts</th>
                                <th>Econ</th>
                                <th>Dots</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(['powerplay', 'middle', 'death'] as const).map(ph => {
                                const r = phaseBowlRows.find((x: any) => x.phase === ph)
                                if (!r) return null
                                return (
                                  <tr key={ph}>
                                    <td style={{ textAlign: 'left', textTransform: 'capitalize' }}>{ph === 'powerplay' ? 'Powerplay' : ph === 'middle' ? 'Middle' : 'Death'}</td>
                                    <td>{fmt(r.legal_balls, 0)}</td>
                                    <td>{fmt(r.runs_conceded, 0)}</td>
                                    <td><span className="key-val">{fmt(r.wickets, 0)}</span></td>
                                    <td>{fmt(r.economy)}</td>
                                    <td>{fmt(r.dot_balls, 0)}</td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Batter vs Bowlers */}
                    {matchupBatterRows.length > 0 && (
                      <div className="profile-panel">
                        <div className="panel-header"><div className="panel-title">As Batter — vs Bowlers</div></div>
                        <div className="table-scroll">
                          <table className="season-table innings-table">
                            <thead>
                              <tr>
                                <th style={{ textAlign: 'left' }}>Bowler</th>
                                <th>Balls</th>
                                <th>Runs</th>
                                <th>SR</th>
                                <th>Dis</th>
                                <th>Bdry%</th>
                              </tr>
                            </thead>
                            <tbody>
                              {matchupBatterRows.map((r: any, i: number) => (
                                <tr key={i}>
                                  <td style={{ textAlign: 'left' }}>{r.bowler_name ?? '—'}</td>
                                  <td>{fmt(r.balls, 0)}</td>
                                  <td><span className="key-val">{fmt(r.runs, 0)}</span></td>
                                  <td>{fmt(r.strike_rate)}</td>
                                  <td>{fmt(r.dismissals, 0)}</td>
                                  <td>{r.boundary_pct != null ? `${Number(r.boundary_pct).toFixed(0)}%` : '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Bowler vs Batters */}
                    {matchupBowlerRows.length > 0 && (
                      <div className="profile-panel">
                        <div className="panel-header"><div className="panel-title">As Bowler — vs Batters</div></div>
                        <div className="table-scroll">
                          <table className="season-table innings-table">
                            <thead>
                              <tr>
                                <th style={{ textAlign: 'left' }}>Batter</th>
                                <th>Balls</th>
                                <th>Runs</th>
                                <th>SR</th>
                                <th>Dis</th>
                                <th>Bdry%</th>
                              </tr>
                            </thead>
                            <tbody>
                              {matchupBowlerRows.map((r: any, i: number) => (
                                <tr key={i}>
                                  <td style={{ textAlign: 'left' }}>{r.batter_name ?? '—'}</td>
                                  <td>{fmt(r.balls, 0)}</td>
                                  <td><span className="key-val">{fmt(r.runs, 0)}</span></td>
                                  <td>{fmt(r.strike_rate)}</td>
                                  <td>{fmt(r.dismissals, 0)}</td>
                                  <td>{r.boundary_pct != null ? `${Number(r.boundary_pct).toFixed(0)}%` : '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {matchupBatterRows.length === 0 && matchupBowlerRows.length === 0 && phaseBatRows.length === 0 && phaseBowlRows.length === 0 && (
                      <div className="empty-profile">Matchup data isn&apos;t available for this player.</div>
                    )}
                  </>
                )}
              </>
            )}

            {/* ── ADVANCED TAB ── */}
            {tab === 'advanced' && (
              <>
                {!wave4Loaded ? (
                  <div className="empty-profile">Loading advanced data…</div>
                ) : (
                  <>
                    {/* Scoring Intent */}
                    {scoringIntentRow && (() => {
                      const si = scoringIntentRow
                      const total = (si.dots ?? 0) + (si.singles ?? 0) + (si.twos ?? 0) + (si.threes ?? 0) + (si.fours ?? 0) + (si.sixes ?? 0)
                      if (total === 0) return null
                      const pct = (n: number) => total > 0 ? ((n / total) * 100).toFixed(1) : '0'
                      const segments: Array<{ label: string; value: number; color: string }> = [
                        { label: 'Dots', value: si.dots ?? 0, color: 'var(--muted)' },
                        { label: '1s', value: si.singles ?? 0, color: '#3b82f6' },
                        { label: '2s', value: si.twos ?? 0, color: '#0ea5e9' },
                        { label: '3s', value: si.threes ?? 0, color: '#06b6d4' },
                        { label: '4s', value: si.fours ?? 0, color: '#f59e0b' },
                        { label: '6s', value: si.sixes ?? 0, color: '#22c55e' },
                      ].filter(s => s.value > 0)
                      return (
                        <div className="profile-panel">
                          <div className="panel-header"><div className="panel-title">Scoring Intent</div></div>
                          <div style={{ display: 'flex', height: 28, borderRadius: 4, overflow: 'hidden', marginBottom: 12 }}>
                            {segments.map(s => (
                              <div
                                key={s.label}
                                style={{ flex: s.value, background: s.color, transition: 'flex 0.3s' }}
                                title={`${s.label}: ${pct(s.value)}%`}
                              />
                            ))}
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px' }}>
                            {segments.map(s => (
                              <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                                <div style={{ width: 10, height: 10, borderRadius: 2, background: s.color }} />
                                <span style={{ color: 'var(--muted)' }}>{s.label}</span>
                                <span style={{ color: 'var(--text)', fontWeight: 700 }}>{pct(s.value)}%</span>
                                <span style={{ color: 'var(--dim)' }}>({s.value})</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )
                    })()}

                    {/* Dismissal Analysis */}
                    {dismissalRows.length > 0 && (
                      <div className="profile-panel">
                        <div className="panel-header"><div className="panel-title">How Out</div></div>
                        <CSSBarChart
                          items={dismissalRows.map((r: any) => ({ label: labelDismissal(r.dismissal_type), value: r.dismissal_count }))}
                          maxVal={Math.max(...dismissalRows.map((r: any) => r.dismissal_count), 1)}
                        />
                      </div>
                    )}

                    {/* Professional Data — Tier 2 batting analytics */}
                    {batBalls.some((b: any) => b.wagon_x != null || b.pitch_length != null || b.shot_type != null || b.execution_quality != null) && (
                      <>
                        <div className="profile-panel">
                          <div className="panel-header"><div className="panel-title">Wagon Wheel</div></div>
                          <WagonWheel balls={batBalls} size={260} />
                        </div>
                        <div className="profile-panel">
                          <div className="panel-header"><div className="panel-title">Pitch Map (as Batter)</div></div>
                          <LengthHeatmap balls={batBalls} />
                        </div>
                        {batBalls.some((b: any) => b.shot_type != null) && (
                          <div className="profile-panel">
                            <div className="panel-header"><div className="panel-title">Shot Types</div></div>
                            <ShotTypeBreakdown balls={batBalls} />
                          </div>
                        )}
                        {batBalls.some((b: any) => b.execution_quality != null || b.decision_quality != null) && (
                          <div className="profile-panel">
                            <div className="panel-header"><div className="panel-title">Quality Scores</div></div>
                            <QualityScorePanel balls={batBalls} />
                          </div>
                        )}
                      </>
                    )}

                    {!scoringIntentRow && dismissalRows.length === 0 && !batBalls.some((b: any) => b.wagon_x != null) && (
                      <div className="empty-profile">Advanced data isn&apos;t available for this player.</div>
                    )}
                  </>
                )}
              </>
            )}

          </div>
        )}
      </div>
    </>
  )
}
