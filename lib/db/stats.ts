import type { Database } from '@/lib/database.types'
import { unwrap } from './errors'
import { allPages, PAGE_SIZE, pageRange, type PageOpts } from './paging'
import { getEntitlements, hasFeature } from './club'
import { listMatchesByIds } from './cricket'
import type { Db } from './types'

type Views = Database['public']['Views']
type BaseFilter = PageOpts & { playerId?: string }
/** Filters are typed per view: a view only accepts the dimensions it has a column for (no silent ignoring). */
export type StatsFilter = BaseFilter
export type SeasonStatsFilter = BaseFilter & { seasonId?: string }
export type CompetitionStatsFilter = BaseFilter & { competitionId?: string | null }
export type SeasonCompetitionStatsFilter = BaseFilter & { seasonId?: string; competitionId?: string | null }

/** One team: a season, or all of them (`seasonId` null). */
export type TeamStatsFilter = BaseFilter & { teamId: string; seasonId: string | null }

type Order = readonly [column: string, ascending?: boolean]
type Spec = {
  /** column(s) matched by `playerId` (any of them). */
  player: readonly string[]
  order: readonly Order[]
}

/** The slice of the PostgREST filter builder fetchView uses (the generic builder's types collapse on a dynamic view name). */
type ViewQuery = PromiseLike<{ data: unknown; error: unknown }> & {
  or(filters: string): ViewQuery
  eq(column: string, value: string): ViewQuery
  is(column: string, value: null): ViewQuery
  order(column: string, opts: { ascending: boolean }): ViewQuery
  range(from: number, to: number): ViewQuery
}

// Analytics views are empty (not an error) while the 'analytics' entitlement is off — enforced inside the views.
async function fetchView<V extends keyof Views>(
  db: Db, view: V, spec: Spec, f?: Omit<SeasonCompetitionStatsFilter, 'seasonId'> & { seasonId?: string | null; teamId?: string },
): Promise<Views[V]['Row'][]> {
  const [a, b] = pageRange(f)
  let q = (db as unknown as { from(v: string): { select(c: string): ViewQuery } }).from(view as string).select('*')
  if (f?.playerId) q = q.or(spec.player.map((c) => `${c}.eq.${f.playerId}`).join(','))
  if (f?.teamId) q = q.eq('team_id', f.teamId)
  if (f?.seasonId === null) q = q.is('season_id', null) // all seasons
  else if (f?.seasonId) q = q.eq('season_id', f.seasonId)
  if (f?.competitionId === null) q = q.is('competition_id', null) // friendlies
  else if (f?.competitionId) q = q.eq('competition_id', f.competitionId)
  for (const [col, asc = true] of spec.order) q = q.order(col, { ascending: asc })
  return unwrap(await q.range(a, b)) as Views[V]['Row'][]
}

const P = ['player_id'] as const
const byRuns: Order[] = [['total_runs', false], ['player_id'], ['team_category']]
const byWickets: Order[] = [['wickets', false], ['player_id'], ['team_category']]
const byDismissals: Order[] = [['total_dismissals', false], ['player_id'], ['team_category']]

// ── batting ─────────────────────────────────────────────────────────────────
export const careerBatting = (db: Db, f?: StatsFilter) => fetchView(db, 'career_batting_stats', { player: P, order: byRuns }, f)
export const seasonBatting = (db: Db, f?: SeasonStatsFilter) =>
  fetchView(db, 'season_batting_stats', { player: P, order: [...byRuns, ['season_id']] }, f)
export const competitionBatting = (db: Db, f?: CompetitionStatsFilter) =>
  fetchView(db, 'competition_batting_stats', { player: P, order: [...byRuns, ['competition_id']] }, f)
export const careerBattingTotals = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'career_batting_totals', { player: P, order: [['total_runs', false], ['player_id']] }, f)

// ── bowling ─────────────────────────────────────────────────────────────────
export const careerBowling = (db: Db, f?: StatsFilter) => fetchView(db, 'career_bowling_stats', { player: P, order: byWickets }, f)
export const seasonBowling = (db: Db, f?: SeasonStatsFilter) =>
  fetchView(db, 'season_bowling_stats', { player: P, order: [...byWickets, ['season_id']] }, f)
export const competitionBowling = (db: Db, f?: CompetitionStatsFilter) =>
  fetchView(db, 'competition_bowling_stats', { player: P, order: [...byWickets, ['competition_id']] }, f)
export const careerBowlingTotals = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'career_bowling_totals', { player: P, order: [['wickets', false], ['player_id']] }, f)

// ── fielding ────────────────────────────────────────────────────────────────
export const careerFielding = (db: Db, f?: StatsFilter) => fetchView(db, 'career_fielding_stats', { player: P, order: byDismissals }, f)
export const seasonFielding = (db: Db, f?: SeasonStatsFilter) =>
  fetchView(db, 'season_fielding_stats', { player: P, order: [...byDismissals, ['season_id']] }, f)
export const competitionFielding = (db: Db, f?: CompetitionStatsFilter) =>
  fetchView(db, 'competition_fielding_stats', { player: P, order: [...byDismissals, ['competition_id']] }, f)

// ── one team ────────────────────────────────────────────────────────────────
export const teamBatting = (db: Db, f: TeamStatsFilter) => fetchView(db, 'team_batting_stats', { player: P, order: [['total_runs', false], ['balls_faced'], ['player_name'], ['player_id']] }, f)
export const teamBowling = (db: Db, f: TeamStatsFilter) => fetchView(db, 'team_bowling_stats', { player: P, order: [['wickets', false], ['runs_conceded'], ['player_name'], ['player_id']] }, f)
export const teamFielding = (db: Db, f: TeamStatsFilter) => fetchView(db, 'team_fielding_stats', { player: P, order: byDismissals }, f)

// ── analytics (entitlement-gated) ───────────────────────────────────────────
export const matchups = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'batter_bowler_matchups', {
    player: ['batter_player_id', 'bowler_player_id'], order: [['batter_player_id'], ['bowler_player_id']],
  }, f)
export const phaseBatting = (db: Db, f?: SeasonStatsFilter) =>
  fetchView(db, 'phase_batting_stats', { player: P, order: [['player_id'], ['season_id'], ['team_category'], ['phase']] }, f)
export const phaseBowling = (db: Db, f?: SeasonStatsFilter) =>
  fetchView(db, 'phase_bowling_stats', { player: P, order: [['player_id'], ['season_id'], ['team_category'], ['phase']] }, f)
export const partnerships = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'partnership_stats', {
    player: ['player1_id', 'player2_id'], order: [['partnership_runs', false], ['innings_id'], ['player1_id'], ['player2_id']],
  }, f)
export const dismissals = (db: Db, f?: SeasonStatsFilter) =>
  fetchView(db, 'dismissal_analysis', {
    player: P, order: [['player_id'], ['season_id'], ['team_category'], ['dismissal_type']],
  }, f)
export const scoringIntent = (db: Db, f?: SeasonStatsFilter) =>
  fetchView(db, 'scoring_intent', { player: P, order: [['player_id'], ['season_id'], ['team_category']] }, f)
export const bowlingPairs = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'bowling_pair_stats', {
    player: ['player1_id', 'player2_id'], order: [['combined_wickets', false], ['innings_id'], ['player1_id'], ['player2_id']],
  }, f)

// ── stats extras (20261202000200) ───────────────────────────────────────────
export const overScoring = (db: Db, f?: SeasonCompetitionStatsFilter) =>
  fetchView(db, 'over_scoring_stats', {
    player: [], order: [['season_id'], ['competition_id'], ['team_category'], ['over_number']],
  }, f)
export const bowlerWicketBreakdown = (db: Db, f?: SeasonStatsFilter) =>
  fetchView(db, 'bowler_wicket_breakdown', {
    player: P, order: [['player_id'], ['season_id'], ['team_category'], ['over_number'], ['dismissal_type'], ['batting_tier']],
  }, f)
export const bowlerOverConsistency = (db: Db, f?: SeasonStatsFilter) =>
  fetchView(db, 'bowler_over_consistency', { player: P, order: [['player_id'], ['season_id'], ['team_category']] }, f)
export const fieldingMatchImpact = (db: Db, f?: SeasonStatsFilter) =>
  fetchView(db, 'fielding_match_impact', { player: P, order: [['player_id'], ['season_id'], ['team_category']] }, f)

// ── per-player innings logs (scorecard views) ───────────────────────────────
export type PlayerBattingInning = Views['batting_scorecard']['Row'] & { match_date: string | null }
export type PlayerBowlingInning = Views['bowling_scorecard']['Row'] & { match_date: string | null }

export const playerReliability = (db: Db, f?: SeasonStatsFilter) =>
  fetchView(db, 'player_reliability', { player: P, order: [['season_id']] }, f)

/** A player's innings (most recent first), with the match date attached from `matches`. */
export async function playerInnings(db: Db, playerId: string): Promise<{ batting: PlayerBattingInning[]; bowling: PlayerBowlingInning[] }> {
  const [bat, bowl] = await Promise.all([
    allPages((page) => fetchView(db, 'batting_scorecard', { player: P, order: [['innings_id']] }, { playerId, page })),
    allPages((page) => fetchView(db, 'bowling_scorecard', { player: P, order: [['innings_id']] }, { playerId, page })),
  ])
  const ids = [...new Set([...bat, ...bowl].map((r) => r.match_id).filter((x): x is string => !!x))]
  const matches = await listMatchesByIds(db, ids)
  const dates = new Map(matches.map((m) => [m.id, m.match_date]))
  const withDate = <T extends { match_id: string | null }>(rows: T[]) =>
    rows
      .map((r) => ({ ...r, match_date: r.match_id ? dates.get(r.match_id) ?? null : null }))
      .sort((a, b) => (b.match_date ?? '').localeCompare(a.match_date ?? ''))
  return { batting: withDate(bat), bowling: withDate(bowl) }
}

/** Best bowling innings (most wickets, then fewest runs), optionally for one team category. */
export async function bestBowlingInnings(db: Db, opts?: { category?: string; limit?: number }): Promise<Views['bowling_scorecard']['Row'][]> {
  let q = db.from('bowling_scorecard').select('*').not('player_id', 'is', null)
  if (opts?.category) q = q.eq('team_category', opts.category)
  return unwrap(
    await q.order('wickets', { ascending: false }).order('runs_conceded').order('innings_id').range(0, (opts?.limit ?? 10) - 1),
  )
}

/** Reads every page of a stats getter (club-scale lists; capped). */
export async function allStatsRows<T>(page: (n: number) => Promise<T[]>, maxPages = 20): Promise<T[]> {
  return allPages(page, PAGE_SIZE, maxPages)
}

export type AnalyticsStatus = 'on' | 'off' | 'unknown'

/**
 * Analytics availability. Entitlements are readable by signed-in users only, so they give a definite 'on' / 'off'.
 * For anon the gated views are the only signal: rows mean 'on'; no rows (feature off OR no data yet) or an error
 * is 'unknown', which callers must not present as "disabled".
 */
export async function getAnalyticsStatus(db: Db): Promise<AnalyticsStatus> {
  try {
    return hasFeature(await getEntitlements(db), 'analytics') ? 'on' : 'off'
  } catch {
    try {
      const rows = unwrap(await db.from('phase_batting_stats').select('player_id').range(0, 0))
      return rows.length > 0 ? 'on' : 'unknown'
    } catch {
      return 'unknown'
    }
  }
}
