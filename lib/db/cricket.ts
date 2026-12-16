import type { Database } from '@/lib/database.types'
import { DbError, unwrap, unwrapCount } from './errors'
import { allPages, firstRow, pageRange, type PageOpts } from './paging'
import type { Db } from './types'
import type { Competition, Ground, Opponent, Team } from './club'

type Tables = Database['public']['Tables']
type Views = Database['public']['Views']
export type Match = Tables['matches']['Row']
export type MatchWithRefs = Match & { opponent: Opponent; ground: Ground | null; team: Team; competition: Competition | null }
export type InningsPublic = Omit<Tables['innings']['Row'], 'end_reason'>
export type BallPublic = Omit<Tables['ball_events']['Row'], 'commentary' | 'fielder_substitute_name' | 'fielder2_substitute_name' | 'penalty_reason'>
export type BattingLine = Views['batting_scorecard']['Row']
export type BowlingLine = Views['bowling_scorecard']['Row']
export type MatchPlayer = Views['public_match_players']['Row']
export type LiveInningsState = Views['live_match_state']['Row']
export type Scorecard = { innings: InningsPublic[]; batting: BattingLine[]; bowling: BowlingLine[]; players: MatchPlayer[] }
export type LiveMatch = { match: MatchWithRefs; innings: LiveInningsState[]; inningsRows: InningsPublic[] }

/** Fixture metadata: the only matches columns authenticated may insert/update directly (status/result come from RPCs). */
/** Left out, the database fills in: free_hit_on_no_ball from the competition, team_id with the team entered in it. */
export type FixtureInput = Pick<Tables['matches']['Insert'],
  'season_id' | 'competition_id' | 'opponent_id' | 'ground_id' | 'match_date' | 'our_team_side' | 'match_format' |
  'scoring_mode' | 'overs_per_innings' | 'xi_size' | 'last_man_stands' | 'max_overs_per_bowler'> &
  Partial<Pick<Tables['matches']['Insert'], 'free_hit_on_no_ball' | 'team_id'>>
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

// Explicit columns: anon has no grant on matches.created_by, so '*' would fail for visitors.
const MATCH_COLUMNS =
  'id, season_id, team_id, competition_id, opponent_id, ground_id, match_date, our_team_side, match_format, scoring_mode, ' +
  'overs_per_innings, xi_size, last_man_stands, max_overs_per_bowler, free_hit_on_no_ball, status, toss_won_by, ' +
  'toss_decision, result_type, winning_side, margin_runs, margin_wickets, result_text, our_score, their_score, availability_window_id, ' +
  'created_at, updated_at'
const MATCH_SELECT = `${MATCH_COLUMNS}, opponent:opponents(*), ground:grounds(*), team:teams!inner(*), competition:competitions(*)`
const BALLS_PAGE_SIZE = 500 // per-match list: a full T20 is ~250-300 deliveries
const LIVE_STATUSES: Match['status'][] = ['in_progress', 'innings_break']

// ── lists ───────────────────────────────────────────────────────────────────

export async function listFixtures(db: Db, opts?: PageOpts & { from?: string; category?: string; teamId?: string }): Promise<MatchWithRefs[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('matches').select(MATCH_SELECT).eq('status', 'upcoming')
  if (opts?.from) q = q.gte('match_date', opts.from)
  if (opts?.category) q = q.eq('team.category', opts.category)
  if (opts?.teamId) q = q.eq('team_id', opts.teamId)
  return unwrap(await q.order('match_date').order('id').range(a, b)) as unknown as MatchWithRefs[]
}

/** Staff list: matches of every status, newest first (coach/scorer/admin). */
export async function listMatchesAdmin(db: Db, opts?: PageOpts): Promise<MatchWithRefs[]> {
  const [a, b] = pageRange(opts)
  return unwrap(await db.from('matches').select(MATCH_SELECT).order('match_date', { ascending: false }).order('id').range(a, b)) as unknown as MatchWithRefs[]
}

export async function listResults(db: Db, opts?: PageOpts & { seasonId?: string; category?: string; teamId?: string }): Promise<MatchWithRefs[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('matches').select(MATCH_SELECT).eq('status', 'completed')
  if (opts?.seasonId) q = q.eq('season_id', opts.seasonId)
  if (opts?.category) q = q.eq('team.category', opts.category)
  if (opts?.teamId) q = q.eq('team_id', opts.teamId)
  return unwrap(await q.order('match_date', { ascending: false }).order('id').range(a, b)) as unknown as MatchWithRefs[]
}

/** Matches (with opponent/ground/competition) for a set of ids; used to attach dates/results to per-player rows. */
export async function listMatchesByIds(db: Db, ids: string[]): Promise<MatchWithRefs[]> {
  const out: MatchWithRefs[] = []
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50)
    out.push(...(unwrap(await db.from('matches').select(MATCH_SELECT).in('id', chunk).range(0, 49)) as unknown as MatchWithRefs[]))
  }
  return out
}

export async function getMatch(db: Db, id: string): Promise<MatchWithRefs> {
  const row = unwrap(await db.from('matches').select(MATCH_SELECT).eq('id', id).maybeSingle())
  if (!row) throw new DbError('NOT_FOUND')
  return row as unknown as MatchWithRefs
}

export async function listLiveMatches(db: Db): Promise<LiveMatch[]> {
  const matches = (await allPages(async (page) => {
    const [a, b] = pageRange({ page })
    return unwrap(
      await db.from('matches').select(MATCH_SELECT).in('status', LIVE_STATUSES).order('match_date').order('id').range(a, b),
    ) as unknown as MatchWithRefs[]
  }))
  if (matches.length === 0) return []
  const ids = matches.map((m) => m.id)
  const [statesRes, rowsRes] = await Promise.all([
    db.from('live_match_state').select('*').in('match_id', ids).order('innings_number'),
    db.from('innings').select(INNINGS_COLUMNS).in('match_id', ids).order('innings_number'),
  ])
  const states = unwrap(statesRes)
  const rows = unwrap(rowsRes) as unknown as InningsPublic[]
  return matches.map((match) => ({
    match,
    innings: states.filter((s) => s.match_id === match.id),
    inningsRows: rows.filter((r) => r.match_id === match.id),
  }))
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

/** Per-innings totals (runs, wickets, legal balls) for any match, from the live state view. */
export async function getInningsStates(db: Db, matchId: string): Promise<LiveInningsState[]> {
  return unwrap(await db.from('live_match_state').select('*').eq('match_id', matchId).order('innings_number'))
}

/** Innings rows for many matches (chunked; innings are few per match). */
export async function listInningsForMatches(db: Db, matchIds: string[]): Promise<InningsPublic[]> {
  const out: InningsPublic[] = []
  for (let i = 0; i < matchIds.length; i += 25) {
    const chunk = matchIds.slice(i, i + 25)
    out.push(...(unwrap(await db.from('innings').select(INNINGS_COLUMNS).in('match_id', chunk).range(0, 199)) as unknown as InningsPublic[]))
  }
  return out
}

/** Batting scorecard lines for many matches (chunked and paged; a chunk can exceed one page). */
export async function listBattingForMatches(db: Db, matchIds: string[]): Promise<BattingLine[]> {
  const out: BattingLine[] = []
  for (let i = 0; i < matchIds.length; i += 10) {
    const chunk = matchIds.slice(i, i + 10)
    for (let page = 0; page < 10; page++) {
      const [a, b] = pageRange({ page })
      const rows = unwrap(
        await db.from('batting_scorecard').select('*').in('match_id', chunk).order('innings_id').order('actual_batting_position').range(a, b),
      )
      out.push(...rows)
      if (rows.length < 100) break
    }
  }
  return out
}

/** sequence_number restarts per innings, so rows are ordered (innings_id, sequence_number); group client-side. */
export async function getMatchBalls(db: Db, matchId: string, opts?: PageOpts & { inningsId?: string }): Promise<BallPublic[]> {
  const [a, b] = pageRange(opts, BALLS_PAGE_SIZE)
  let q = db.from('ball_events').select(BALL_COLUMNS).eq('match_id', matchId)
  if (opts?.inningsId) q = q.eq('innings_id', opts.inningsId)
  return unwrap(await q.order('innings_id').order('sequence_number').range(a, b)) as unknown as BallPublic[]
}

/** Every ball of one innings (or the whole match), reading `getMatchBalls` pages until a short page comes back. */
export async function getAllMatchBalls(db: Db, matchId: string, inningsId?: string): Promise<BallPublic[]> {
  const out: BallPublic[] = []
  for (let page = 0; page < 200; page++) {
    const rows = await getMatchBalls(db, matchId, { page, inningsId })
    out.push(...rows)
    if (rows.length < BALLS_PAGE_SIZE) break
  }
  return out
}

/**
 * One player's batted balls across the given matches (per-match fetches, never a whole-career pull):
 * resolves the player's match_player ids through public_match_players, then filters each match's balls.
 */
export async function getPlayerBattingBalls(db: Db, playerId: string, matchIds: string[]): Promise<BallPublic[]> {
  const out: BallPublic[] = []
  for (const matchId of matchIds) {
    const mps = unwrap(await db.from('public_match_players').select('id').eq('match_id', matchId).eq('player_id', playerId))
    const mine = new Set(mps.map((m) => m.id as string))
    if (mine.size === 0) continue
    const balls = await getAllMatchBalls(db, matchId)
    out.push(...balls.filter((b) => mine.has(b.batter_id)))
  }
  return out
}

// ── fixture writes (coach/admin; RLS limits to upcoming matches) ────────────

export async function createFixture(db: Db, input: FixtureInput): Promise<Match> {
  // A missing free_hit_on_no_ball is filled by the matches defaults trigger (the generated type cannot know that).
  return unwrap(await db.from('matches').insert(input as Tables['matches']['Insert']).select().single())
}

/** Creates every fixture or, when one is refused, none (a single insert). */
export async function createFixtures(db: Db, inputs: FixtureInput[]): Promise<void> {
  unwrap(await db.from('matches').insert(inputs as Tables['matches']['Insert'][]).select('id'))
}

export type DayMatch = { id: string; team_id: string; opponent: { canonical_name: string } }
/** The matches (not cancelled) starting in [from, to): what a fixture day would be added to. */
export async function listMatchesBetween(db: Db, from: string, to: string): Promise<DayMatch[]> {
  return unwrap(await db.from('matches').select('id, team_id, opponent:opponents(canonical_name)')
    .gte('match_date', from).lt('match_date', to).neq('status', 'cancelled').order('match_date').limit(200)) as unknown as DayMatch[]
}

export async function updateFixture(db: Db, id: string, patch: FixturePatch): Promise<Match> {
  return firstRow(unwrap(await db.from('matches').update(patch).eq('id', id).select())) // zero rows == RLS / not upcoming
}

export async function deleteFixture(db: Db, id: string): Promise<void> {
  firstRow(unwrap(await db.from('matches').delete().eq('id', id).select('id')))
}

// ── aggregates ──────────────────────────────────────────────────────────────

export interface MatchResultInput {
  result_type: NonNullable<Match['result_type']>
  /** One of the two, for a win or loss; both empty = the margin is not known. */
  margin_runs?: number
  margin_wickets?: number
  our_score?: string
  their_score?: string
}

/** Coach or admin: the result of a match that was not scored here (also corrects one). Returns the result text. */
export async function recordMatchResult(db: Db, matchId: string, result: MatchResultInput): Promise<string> {
  return unwrap(await db.rpc('record_match_result', { match_id: matchId, result: { ...result } }))
}

export async function countWins(db: Db, seasonId?: string): Promise<number> {
  let q = db.from('matches').select('id', { count: 'exact', head: true }).eq('result_type', 'win')
  if (seasonId) q = q.eq('season_id', seasonId)
  return unwrapCount(await q)
}

export async function countCompleted(db: Db, seasonId?: string): Promise<number> {
  let q = db.from('matches').select('id', { count: 'exact', head: true }).eq('status', 'completed')
  if (seasonId) q = q.eq('season_id', seasonId)
  return unwrapCount(await q)
}

// ── realtime ────────────────────────────────────────────────────────────────

let channelSeq = 0 // realtime-js returns the existing channel for a repeated topic, so each subscription needs its own

export type MatchChange = { table: 'matches' | 'innings' | 'ball_events'; eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new: unknown; old: unknown }

/** Subscribes to one match's rows on matches/innings/ball_events. Returns a synchronous unsubscribe. */
export function subscribeMatch(
  db: Db,
  matchId: string,
  onChange: (change: MatchChange) => void,
  onStatus?: (status: string) => void,
): () => void {
  const watch = (table: MatchChange['table'], filter: string) => ({ event: '*' as const, schema: 'public', table, filter })
  const handle = (table: MatchChange['table']) => (p: { eventType: MatchChange['eventType']; new: unknown; old: unknown }) =>
    onChange({ table, eventType: p.eventType, new: p.new, old: p.old })
  const channel = db
    .channel(`match:${matchId}:${++channelSeq}`)
    .on('postgres_changes', watch('matches', `id=eq.${matchId}`), handle('matches'))
    .on('postgres_changes', watch('innings', `match_id=eq.${matchId}`), handle('innings'))
    .on('postgres_changes', watch('ball_events', `match_id=eq.${matchId}`), handle('ball_events'))
    // Realtime cannot filter DELETE events (the old record carries only the primary key), so an undo
    // (undo_last_ball deletes the row) never matches the filter above. Listen to every ball delete instead: they
    // only happen on undo, and handlers treat an unknown id as a no-op (or just refetch).
    .on('postgres_changes', { event: 'DELETE' as const, schema: 'public', table: 'ball_events' }, handle('ball_events'))
    .subscribe(onStatus ? (status) => onStatus(status) : undefined)
  return () => { void db.removeChannel(channel) }
}

// ── Opposition player lists (staff only: scorer, coach, admin) ──────────────────────────────────────

/** One entry of an opponent's player list ('First Surname' in `name`), with when they last played and how often. */
export type OppositionPlayerOption = {
  id: string; firstName: string; lastName: string; name: string; lastPlayed: string | null; matches: number
}

const OPPOSITION_LIST_MAX = 500

/**
 * An opponent's player list (removed entries only with `includeArchived`), most recently played first, then
 * never-played entries by name. Members and visitors get an empty list (RLS).
 */
export async function listOppositionPlayers(
  db: Db, opponentId: string, opts?: { includeArchived?: boolean },
): Promise<(OppositionPlayerOption & { archived: boolean })[]> {
  let q = db.from('opposition_players').select('id, first_name, last_name, name, archived_at').eq('opponent_id', opponentId)
  if (!opts?.includeArchived) q = q.is('archived_at', null)
  const entries = unwrap(await q.order('last_name').order('first_name').range(0, OPPOSITION_LIST_MAX - 1))
  if (!entries.length) return []
  const played = unwrap(await db.from('match_players')
    .select('opposition_player_id, matches!inner(match_date)')
    .in('opposition_player_id', entries.map((e) => e.id))
    .range(0, OPPOSITION_LIST_MAX * 20 - 1)) as unknown as { opposition_player_id: string; matches: { match_date: string } }[]
  const stats = new Map<string, { last: string; n: number }>()
  for (const r of played) {
    const s = stats.get(r.opposition_player_id)
    const d = r.matches.match_date
    stats.set(r.opposition_player_id, { last: !s || d > s.last ? d : s.last, n: (s?.n ?? 0) + 1 })
  }
  return entries
    .map((e) => ({
      id: e.id, firstName: e.first_name, lastName: e.last_name, name: e.name ?? `${e.first_name} ${e.last_name}`,
      archived: e.archived_at !== null,
      lastPlayed: stats.get(e.id)?.last ?? null, matches: stats.get(e.id)?.n ?? 0,
    }))
    .sort((a, b) => (b.lastPlayed ?? '').localeCompare(a.lastPlayed ?? '')
      || a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName))
}

/** Active list entries per opponent id (opponents with none are absent). */
export async function countOppositionPlayers(db: Db): Promise<Record<string, number>> {
  const rows = await allPages(async (page) => unwrap(await db.from('opposition_players').select('opponent_id')
    .is('archived_at', null).order('id').range(...pageRange({ page }))))
  const out: Record<string, number> = {}
  for (const r of rows) out[r.opponent_id] = (out[r.opponent_id] ?? 0) + 1
  return out
}

/** Admin: rename a list entry (past scorecards keep their per-match name). DUPLICATE_NAME on a clash. */
export async function renameOppositionPlayer(db: Db, id: string, firstName: string, lastName: string): Promise<void> {
  unwrap(await db.rpc('rename_opposition_player', { opposition_player_id: id, first_name: firstName, last_name: lastName }))
}

/** Admin: remove (archive) or restore a list entry. */
export async function setOppositionPlayerArchived(db: Db, id: string, archived: boolean): Promise<void> {
  firstRow(unwrap(await db.from('opposition_players')
    .update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id).select('id')))
}

/**
 * Public calendar feed: matches of every status from `from` (ISO) onwards, oldest first, optionally limited to a
 * category and/or competition. Same anon-visible columns and joins as the fixtures list.
 */
export async function listCalendarMatches(
  db: Db,
  opts: { from: string; category?: string; competitionId?: string; teamId?: string },
): Promise<MatchWithRefs[]> {
  return allPages(async (page) => {
    const [a, b] = pageRange({ page })
    let q = db.from('matches').select(MATCH_SELECT).gte('match_date', opts.from)
    if (opts.category) q = q.eq('team.category', opts.category)
    if (opts.competitionId) q = q.eq('competition_id', opts.competitionId)
    if (opts.teamId) q = q.eq('team_id', opts.teamId)
    return unwrap(await q.order('match_date').order('id').range(a, b)) as unknown as MatchWithRefs[]
  })
}
