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
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { useSession } from '@/components/layout/SessionProvider'
import type { BattingInning, SeasonBatting } from '@/lib/stats/types'
import type { CareerBatting, CareerBowling, CareerFielding, SeasonBowling, SeasonFielding, BowlingInning, PlayerInfo, ProfileTab } from './types'

export function useProfileData() {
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

  return {
    userId, playerId, tab, setTab, categoryFilter, setCategoryFilter, player, setPlayer, careerBatRows, setCareerBatRows, careerBowlRows, setCareerBowlRows, careerFieldRows, setCareerFieldRows, seasonBat, setSeasonBat, seasonBowl, setSeasonBowl, seasonField, setSeasonField, battingLog, setBattingLog, bowlingLog, setBowlingLog, loading, setLoading, notFound, setNotFound, showAllBat, setShowAllBat, showAllBowl, setShowAllBowl, batBalls, setBatBalls, matchResultMap, setMatchResultMap, matchOpponentMap, setMatchOpponentMap, matchCategoryMap, setMatchCategoryMap, matchWinMap, setMatchWinMap, reliabilityData, setReliabilityData, analyticsOff, setAnalyticsOff, matchupBatterRows, setMatchupBatterRows, matchupBowlerRows, setMatchupBowlerRows, dismissalRows, setDismissalRows, wave4Loaded, setWave4Loaded, phaseBatRowsAll, setPhaseBatRowsAll, phaseBowlRowsAll, setPhaseBowlRowsAll, intentRows, setIntentRows, wicketRows, setWicketRows, consistencyRows, setConsistencyRows, impactRows, setImpactRows
  }
}

export type ProfileData = ReturnType<typeof useProfileData>
