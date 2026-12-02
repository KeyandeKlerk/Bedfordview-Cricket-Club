import type { Database } from '@/lib/database.types'
import { unwrap } from './errors'
import { pageRange, type PageOpts } from './paging'
import type { Db } from './types'

type Views = Database['public']['Views']
export type StatsFilter = PageOpts & { playerId?: string; seasonId?: string; competitionId?: string }

type Order = readonly [column: string, ascending?: boolean]
type Spec = {
  /** column(s) matched by `playerId` (any of them). */
  player: readonly string[]
  /** present only on views that carry the column; the filter is otherwise ignored. */
  season?: boolean
  competition?: boolean
  order: readonly Order[]
}

// Analytics views are empty (not an error) while the 'analytics' entitlement is off — enforced inside the views.
async function fetchView<V extends keyof Views>(db: Db, view: V, spec: Spec, f?: StatsFilter): Promise<Views[V]['Row'][]> {
  const [a, b] = pageRange(f)
  // Dynamic view name: the generic query builder types collapse, so go through an untyped handle.
  let q = (db as unknown as { from(v: string): any }).from(view as string).select('*')
  if (f?.playerId) q = q.or(spec.player.map((c) => `${c}.eq.${f.playerId}`).join(','))
  if (f?.seasonId && spec.season) q = q.eq('season_id', f.seasonId)
  if (f?.competitionId && spec.competition) q = q.eq('competition_id', f.competitionId)
  for (const [col, asc = true] of spec.order) q = q.order(col, { ascending: asc })
  return unwrap(await q.range(a, b)) as Views[V]['Row'][]
}

const P = ['player_id'] as const
const byRuns: Order[] = [['total_runs', false], ['player_id'], ['team_category']]
const byWickets: Order[] = [['wickets', false], ['player_id'], ['team_category']]
const byDismissals: Order[] = [['total_dismissals', false], ['player_id'], ['team_category']]

// ── batting ─────────────────────────────────────────────────────────────────
export const careerBatting = (db: Db, f?: StatsFilter) => fetchView(db, 'career_batting_stats', { player: P, order: byRuns }, f)
export const seasonBatting = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'season_batting_stats', { player: P, season: true, order: [...byRuns, ['season_id']] }, f)
export const competitionBatting = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'competition_batting_stats', { player: P, competition: true, order: [...byRuns, ['competition_id']] }, f)
export const careerBattingTotals = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'career_batting_totals', { player: P, order: [['total_runs', false], ['player_id']] }, f)

// ── bowling ─────────────────────────────────────────────────────────────────
export const careerBowling = (db: Db, f?: StatsFilter) => fetchView(db, 'career_bowling_stats', { player: P, order: byWickets }, f)
export const seasonBowling = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'season_bowling_stats', { player: P, season: true, order: [...byWickets, ['season_id']] }, f)
export const competitionBowling = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'competition_bowling_stats', { player: P, competition: true, order: [...byWickets, ['competition_id']] }, f)
export const careerBowlingTotals = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'career_bowling_totals', { player: P, order: [['wickets', false], ['player_id']] }, f)

// ── fielding ────────────────────────────────────────────────────────────────
export const careerFielding = (db: Db, f?: StatsFilter) => fetchView(db, 'career_fielding_stats', { player: P, order: byDismissals }, f)
export const seasonFielding = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'season_fielding_stats', { player: P, season: true, order: [...byDismissals, ['season_id']] }, f)
export const competitionFielding = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'competition_fielding_stats', { player: P, competition: true, order: [...byDismissals, ['competition_id']] }, f)

// ── analytics (entitlement-gated) ───────────────────────────────────────────
export const matchups = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'batter_bowler_matchups', {
    player: ['batter_player_id', 'bowler_player_id'], order: [['batter_player_id'], ['bowler_player_id']],
  }, f)
export const phaseBatting = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'phase_batting_stats', { player: P, season: true, order: [['player_id'], ['season_id'], ['team_category'], ['phase']] }, f)
export const phaseBowling = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'phase_bowling_stats', { player: P, season: true, order: [['player_id'], ['season_id'], ['team_category'], ['phase']] }, f)
export const partnerships = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'partnership_stats', {
    player: ['player1_id', 'player2_id'], order: [['partnership_runs', false], ['innings_id'], ['player1_id'], ['player2_id']],
  }, f)
export const dismissals = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'dismissal_analysis', {
    player: P, season: true, order: [['player_id'], ['season_id'], ['team_category'], ['dismissal_type']],
  }, f)
export const scoringIntent = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'scoring_intent', { player: P, season: true, order: [['player_id'], ['season_id'], ['team_category']] }, f)
export const bowlingPairs = (db: Db, f?: StatsFilter) =>
  fetchView(db, 'bowling_pair_stats', {
    player: ['player1_id', 'player2_id'], order: [['combined_wickets', false], ['innings_id'], ['player1_id'], ['player2_id']],
  }, f)
