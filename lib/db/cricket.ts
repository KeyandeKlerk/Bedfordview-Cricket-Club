import type { Database } from '@/lib/database.types'
import { DbError, unwrap } from './errors'
import { firstRow, pageRange, type PageOpts } from './paging'
import type { Db } from './types'
import type { Competition, Ground, Opponent } from './club'

type Tables = Database['public']['Tables']
type Views = Database['public']['Views']
export type Match = Tables['matches']['Row']
export type MatchWithRefs = Match & { opponent: Opponent; ground: Ground | null; competition: Competition }
export type InningsPublic = Omit<Tables['innings']['Row'], 'end_reason'>
export type BallPublic = Omit<Tables['ball_events']['Row'], 'commentary' | 'fielder_substitute_name' | 'fielder2_substitute_name' | 'penalty_reason'>
export type BattingLine = Views['batting_scorecard']['Row']
export type BowlingLine = Views['bowling_scorecard']['Row']
export type MatchPlayer = Views['public_match_players']['Row']
export type LiveInningsState = Views['live_match_state']['Row']
export type Scorecard = { innings: InningsPublic[]; batting: BattingLine[]; bowling: BowlingLine[]; players: MatchPlayer[] }
export type LiveMatch = { match: MatchWithRefs; innings: LiveInningsState[] }

/** Fixture metadata: the only matches columns authenticated may insert/update directly (status/result come from RPCs). */
export type FixtureInput = Pick<Tables['matches']['Insert'],
  'season_id' | 'competition_id' | 'opponent_id' | 'ground_id' | 'match_date' | 'our_team_side' | 'match_format' |
  'scoring_mode' | 'overs_per_innings' | 'xi_size' | 'last_man_stands' | 'max_overs_per_bowler' | 'free_hit_on_no_ball'>
export type FixturePatch = Partial<FixtureInput>

// Mirror the anon column-level grants on innings / ball_events; anon must never `select('*')` these.
const INNINGS_COLUMNS =
  'id, match_id, innings_number, batting_side, status, target, bonus_runs, is_dls, total_overs_override, ' +
  'opening_striker_id, opening_non_striker_id, opening_bowler_id, created_at, updated_at'
const BALL_COLUMNS =
  'id, innings_id, match_id, sequence_number, over_number, ball_in_over, batter_id, non_striker_id, bowler_id, runs_off_bat, ' +
  'extras_type, extras_runs, noball_runs_type, is_boundary_four, is_boundary_six, is_non_delivery, dismissal_type, ' +
  'dismissed_player_id, fielder_id, fielder2_id, penalty_to_fielding, wagon_x, wagon_y, pitch_length, pitch_line, shot_type, ' +
  'bowling_type, execution_quality, decision_quality, created_at'

const MATCH_SELECT = '*, opponent:opponents(*), ground:grounds(*), competition:competitions!inner(*)'
const BALLS_PAGE_SIZE = 500 // per-match list: a full T20 is ~250-300 deliveries
const LIVE_STATUSES: Match['status'][] = ['in_progress', 'innings_break']

// ── lists ───────────────────────────────────────────────────────────────────

export async function listFixtures(db: Db, opts?: PageOpts & { from?: string; category?: string }): Promise<MatchWithRefs[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('matches').select(MATCH_SELECT).eq('status', 'upcoming')
  if (opts?.from) q = q.gte('match_date', opts.from)
  if (opts?.category) q = q.eq('competition.category', opts.category)
  return unwrap(await q.order('match_date').order('id').range(a, b)) as unknown as MatchWithRefs[]
}

export async function listResults(db: Db, opts?: PageOpts & { seasonId?: string; category?: string }): Promise<MatchWithRefs[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('matches').select(MATCH_SELECT).eq('status', 'completed')
  if (opts?.seasonId) q = q.eq('season_id', opts.seasonId)
  if (opts?.category) q = q.eq('competition.category', opts.category)
  return unwrap(await q.order('match_date', { ascending: false }).order('id').range(a, b)) as unknown as MatchWithRefs[]
}

export async function getMatch(db: Db, id: string): Promise<MatchWithRefs> {
  const row = unwrap(await db.from('matches').select(MATCH_SELECT).eq('id', id).maybeSingle())
  if (!row) throw new DbError('NOT_FOUND')
  return row as unknown as MatchWithRefs
}

export async function listLiveMatches(db: Db): Promise<LiveMatch[]> {
  const matches = unwrap(
    await db.from('matches').select(MATCH_SELECT).in('status', LIVE_STATUSES).order('match_date').order('id').range(0, 99),
  ) as unknown as MatchWithRefs[]
  if (matches.length === 0) return []
  const states = unwrap(
    await db.from('live_match_state').select('*').in('match_id', matches.map((m) => m.id)).order('innings_number'),
  )
  return matches.map((match) => ({ match, innings: states.filter((s) => s.match_id === match.id) }))
}

// ── scorecard / ball-by-ball ────────────────────────────────────────────────

export async function getScorecard(db: Db, matchId: string): Promise<Scorecard> {
  const [innings, batting, bowling, players] = await Promise.all([
    db.from('innings').select(INNINGS_COLUMNS).eq('match_id', matchId).order('innings_number'),
    db.from('batting_scorecard').select('*').eq('match_id', matchId).order('innings_id').order('actual_batting_position'),
    db.from('bowling_scorecard').select('*').eq('match_id', matchId).order('innings_id').order('player_name'),
    db.from('public_match_players').select('*').eq('match_id', matchId).order('side').order('batting_order'),
  ])
  return {
    innings: unwrap(innings) as unknown as InningsPublic[],
    batting: unwrap(batting),
    bowling: unwrap(bowling),
    players: unwrap(players),
  }
}

/** sequence_number restarts per innings, so rows are ordered (innings_id, sequence_number); group client-side. */
export async function getMatchBalls(db: Db, matchId: string, opts?: PageOpts & { inningsId?: string }): Promise<BallPublic[]> {
  const [a, b] = pageRange(opts, BALLS_PAGE_SIZE)
  let q = db.from('ball_events').select(BALL_COLUMNS).eq('match_id', matchId)
  if (opts?.inningsId) q = q.eq('innings_id', opts.inningsId)
  return unwrap(await q.order('innings_id').order('sequence_number').range(a, b)) as unknown as BallPublic[]
}

// ── fixture writes (coach/admin; RLS limits to upcoming matches) ────────────

export async function createFixture(db: Db, input: FixtureInput): Promise<Match> {
  return unwrap(await db.from('matches').insert(input).select().single())
}

export async function updateFixture(db: Db, id: string, patch: FixturePatch): Promise<Match> {
  return firstRow(unwrap(await db.from('matches').update(patch).eq('id', id).select())) // zero rows == RLS / not upcoming
}

export async function deleteFixture(db: Db, id: string): Promise<void> {
  firstRow(unwrap(await db.from('matches').delete().eq('id', id).select('id')))
}

// ── aggregates ──────────────────────────────────────────────────────────────

export async function countWins(db: Db, seasonId?: string): Promise<number> {
  let q = db.from('matches').select('id', { count: 'exact', head: true }).eq('result_type', 'win')
  if (seasonId) q = q.eq('season_id', seasonId)
  const r = await q
  unwrap({ data: null, error: r.error })
  return r.count ?? 0
}

// ── realtime ────────────────────────────────────────────────────────────────

let channelSeq = 0 // realtime-js returns the existing channel for a repeated topic, so each subscription needs its own

export type MatchChange = { table: 'matches' | 'innings' | 'ball_events'; eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new: unknown; old: unknown }

/** Subscribes to one match's rows on matches/innings/ball_events. Returns a synchronous unsubscribe. */
export function subscribeMatch(db: Db, matchId: string, onChange: (change: MatchChange) => void): () => void {
  const watch = (table: MatchChange['table'], filter: string) => ({ event: '*' as const, schema: 'public', table, filter })
  const handle = (table: MatchChange['table']) => (p: { eventType: MatchChange['eventType']; new: unknown; old: unknown }) =>
    onChange({ table, eventType: p.eventType, new: p.new, old: p.old })
  const channel = db
    .channel(`match:${matchId}:${++channelSeq}`)
    .on('postgres_changes', watch('matches', `id=eq.${matchId}`), handle('matches'))
    .on('postgres_changes', watch('innings', `match_id=eq.${matchId}`), handle('innings'))
    .on('postgres_changes', watch('ball_events', `match_id=eq.${matchId}`), handle('ball_events'))
    .subscribe()
  return () => { void db.removeChannel(channel) }
}
