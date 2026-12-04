import type { Database, Json } from '@/lib/database.types'
import { DbError, isDbError, unwrap } from './errors'
import type { Db } from './types'

type Tables = Database['public']['Tables']
type Enums = Database['public']['Enums']
export type BallRow = Tables['ball_events']['Row']
export type TeamSide = Enums['team_side']
export type TossDecision = Enums['toss_decision']
export type ScoringStatus = Database['public']['Views']['match_scoring_status']['Row']
export type LockGrant = { held: true; expires_at: string }

/** Columns the server owns on record_ball (client values are ignored, so they are not sent). */
type ServerOwned = 'match_id' | 'sequence_number' | 'over_number' | 'ball_in_over' | 'created_at'
/** A ball for record_ball: a client-generated uuid `id`, the innings, and the delivery columns (annotations included). */
export type BallInput = Omit<Tables['ball_events']['Insert'], ServerOwned | 'id'> & { id: string; innings_id: string }
/** Patchable columns for correct_ball (see COMMENT ON FUNCTION public.correct_ball). */
export type BallPatch = Partial<Pick<BallRow,
  'runs_off_bat' | 'extras_type' | 'extras_runs' | 'noball_runs_type' | 'is_boundary_four' | 'is_boundary_six' |
  'dismissal_type' | 'dismissed_player_id' | 'fielder_id' | 'fielder_substitute_name' | 'fielder2_id' |
  'fielder2_substitute_name' | 'batter_id' | 'non_striker_id' | 'bowler_id' | 'commentary' | 'wagon_x' | 'wagon_y' |
  'pitch_length' | 'pitch_line' | 'shot_type' | 'bowling_type' | 'execution_quality' | 'decision_quality'>>

/** One XI entry: club players by player_id, opposition by name. */
export type XiEntry = { player_id?: string; name?: string; first_name?: string; last_name?: string; opposition_player_id?: string; is_captain?: boolean; is_keeper?: boolean; batting_order?: number | null; /** The 12th man: not in the XI, never bats or bowls. */ is_substitute?: boolean }
/** A side's XI: a bare array (= full side) or `{short_side, players}` (short_side allows fewer than xi_size, min 2). */
export type XiInput = XiEntry[] | { short_side: boolean; players: XiEntry[] }

const SESSION_KEY = 'scorer-session-id'

// ── session ─────────────────────────────────────────────────────────────────

/** Per-tab scorer session id (sessionStorage), created on first use. Browser only. */
export function getScorerSessionId(): string {
  if (typeof window === 'undefined' || typeof sessionStorage === 'undefined') {
    throw new Error('getScorerSessionId() is browser-only')
  }
  let id = sessionStorage.getItem(SESSION_KEY)
  if (!id) {
    id = crypto.randomUUID()
    sessionStorage.setItem(SESSION_KEY, id)
  }
  return id
}

// ── lock ────────────────────────────────────────────────────────────────────

/** LOCK_HELD (detail names the holder) while another session holds an unexpired lock. */
export async function acquireLock(db: Db, matchId: string, sessionId: string): Promise<LockGrant> {
  return unwrap(await db.rpc('acquire_scoring_lock', { match_id: matchId, session_id: sessionId })) as LockGrant
}

/** Heartbeat (~30s). NOT_LOCK_HOLDER once the lock was taken over. */
export async function renewLock(db: Db, matchId: string, sessionId: string): Promise<LockGrant> {
  return unwrap(await db.rpc('renew_scoring_lock', { match_id: matchId, session_id: sessionId })) as LockGrant
}

export async function releaseLock(db: Db, matchId: string, sessionId: string): Promise<void> {
  unwrap(await db.rpc('release_scoring_lock', { match_id: matchId, session_id: sessionId }))
}

/**
 * Release from `pagehide`. A supabase-js call awaits the auth session before it sends, so the browser cancels it as
 * the page unloads and the lock stays held for its 2-minute expiry. This is a `keepalive` request, which the browser
 * still delivers after the page is gone; it needs the caller's access token up front. Fire and forget.
 */
export function releaseLockOnUnload(matchId: string, sessionId: string, accessToken: string): void {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return
  try {
    void fetch(`${url}/rest/v1/rpc/release_scoring_lock`, {
      method: 'POST',
      keepalive: true,
      headers: { apikey: key, Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ match_id: matchId, session_id: sessionId }),
    }).catch(() => undefined)
  } catch {
    // fetch threw synchronously (no fetch / keepalive quota): the server's lock expiry is the fallback
  }
}

export async function requestHandover(db: Db, matchId: string, toUserId: string): Promise<void> {
  unwrap(await db.rpc('request_handover', { match_id: matchId, to_user_id: toUserId }))
}

export async function acceptHandover(db: Db, matchId: string, sessionId: string): Promise<LockGrant> {
  return unwrap(await db.rpc('accept_handover', { match_id: matchId, session_id: sessionId })) as LockGrant
}

export type ScorerCandidate = { user_id: string; display_name: string }

/** Users scoring can be handed over to (scorer or admin), with display names; caller must be scorer/coach/admin. */
export async function listScorers(db: Db): Promise<ScorerCandidate[]> {
  return unwrap(await db.rpc('list_scorers')) as ScorerCandidate[]
}

/** True when the lock holder has offered this match to the caller (accept_handover will succeed). */
export async function myPendingHandover(db: Db, matchId: string): Promise<boolean> {
  return unwrap(await db.rpc('my_pending_handover', { match_id: matchId })) === true
}

/** Who is scoring (display name, since); null when no live lock. */
export async function getScoringStatus(db: Db, matchId: string): Promise<ScoringStatus | null> {
  return unwrap(await db.from('match_scoring_status').select('match_id, scorer_display_name, since').eq('match_id', matchId).maybeSingle())
}

// ── setup ───────────────────────────────────────────────────────────────────

export async function startMatch(
  db: Db, matchId: string, homeXi: XiInput, awayXi: XiInput, tossWinner: TeamSide, tossDecision: TossDecision,
): Promise<void> {
  unwrap(await db.rpc('start_match', {
    match_id: matchId, home_xi: homeXi as unknown as Json, away_xi: awayXi as unknown as Json,
    toss_winner: tossWinner, toss_decision: tossDecision,
  }))
}

/** Playing condition, lock holder only: free hit after a no-ball, before the first ball (MATCH_STARTED after). */
export async function setMatchFreeHit(db: Db, matchId: string, freeHit: boolean, sessionId: string): Promise<void> {
  unwrap(await db.rpc('set_match_free_hit', { match_id: matchId, free_hit: freeHit, session_id: sessionId }))
}

/** Before the first ball only (MATCH_STARTED after); removes a started innings' openers. */
export async function amendMatchSetup(db: Db, matchId: string, homeXi: XiInput, awayXi: XiInput): Promise<void> {
  unwrap(await db.rpc('amend_match_setup', { match_id: matchId, home_xi: homeXi as unknown as Json, away_xi: awayXi as unknown as Json }))
}

/** Ids are match_players ids. Returns the innings id. */
export async function startInnings(
  db: Db, matchId: string, inningsNo: number, strikerId: string, nonStrikerId: string, bowlerId: string,
): Promise<string> {
  return unwrap(await db.rpc('start_innings', {
    match_id: matchId, innings_no: inningsNo, striker_id: strikerId, non_striker_id: nonStrikerId, bowler_id: bowlerId,
  })) as string
}

// ── balls ───────────────────────────────────────────────────────────────────

/**
 * Records one ball; returns the stored row (server-computed sequence/over/ball_in_over). Idempotent on ball.id.
 * expectedSequence = current max + 1. Errors: SEQUENCE_CONFLICT (see conflictCurrentMax), NOT_LOCK_HOLDER,
 * INVALID_BALL (detail "<reason>: text"; see isUndoneBall), INNINGS_NOT_IN_PROGRESS, FEATURE_DISABLED.
 */
export async function recordBall(db: Db, ball: BallInput, expectedSequence: number, sessionId: string): Promise<BallRow> {
  return unwrap(await db.rpc('record_ball', {
    ball: ball as unknown as Json, expected_sequence: expectedSequence, session_id: sessionId,
  })) as BallRow
}

/** Returns the undone ball's id. */
export async function undoLastBall(db: Db, inningsId: string, sessionId: string): Promise<string> {
  return unwrap(await db.rpc('undo_last_ball', { innings_id: inningsId, session_id: sessionId })) as string
}

export async function correctBall(db: Db, ballId: string, patch: BallPatch, sessionId: string): Promise<BallRow> {
  return unwrap(await db.rpc('correct_ball', { ball_id: ballId, patch: patch as unknown as Json, session_id: sessionId })) as BallRow
}

/** SEQUENCE_CONFLICT detail is "Expected sequence N; current max is M." → M, else null. */
export function conflictCurrentMax(e: unknown): number | null {
  if (!isDbError(e, 'SEQUENCE_CONFLICT')) return null
  const m = e.detail?.match(/current max is (\d+)/)
  return m ? Number(m[1]) : null
}

/** record_ball refused a replay of an undone ball id (INVALID_BALL, reason UNDONE). */
export function isUndoneBall(e: unknown): boolean {
  return isDbError(e, 'INVALID_BALL') && (e as DbError).detail?.startsWith('UNDONE:') === true
}

/**
 * Lock holder: revise a live or pending innings. `overs` sets total_overs_override (not below overs started);
 * `target` sets the target with `isDls`. Omitted values are left unchanged.
 */
export async function reviseInnings(
  db: Db, inningsId: string, revision: { overs?: number; target?: number; isDls?: boolean }, sessionId: string,
): Promise<void> {
  unwrap(await db.rpc('revise_innings', {
    innings_id: inningsId, overs: revision.overs, target: revision.target, is_dls: revision.isDls ?? false, session_id: sessionId,
  }))
}

// ── innings / match end ─────────────────────────────────────────────────────

export async function endInnings(db: Db, inningsId: string, reason: string, sessionId: string): Promise<void> {
  unwrap(await db.rpc('end_innings', { innings_id: inningsId, reason, session_id: sessionId }))
}

export async function declareInnings(db: Db, inningsId: string, sessionId: string): Promise<void> {
  unwrap(await db.rpc('declare_innings', { innings_id: inningsId, session_id: sessionId }))
}

/** Writes the result, releases the lock; returns the result JSON. */
export async function completeMatch(db: Db, matchId: string, sessionId: string): Promise<Json> {
  return unwrap(await db.rpc('complete_match', { match_id: matchId, session_id: sessionId }))
}

/** Scorer, coach or admin; no lock needed. */
export async function abandonMatch(db: Db, matchId: string, reason: string): Promise<void> {
  unwrap(await db.rpc('abandon_match', { match_id: matchId, reason }))
}

export async function awardPenaltyRuns(
  db: Db, matchId: string, toSide: TeamSide, runs: number, reason: string, sessionId: string,
): Promise<void> {
  unwrap(await db.rpc('award_penalty_runs', { match_id: matchId, to_side: toSide, runs, reason, session_id: sessionId }))
}

// ── scorer page reads ───────────────────────────────────────────────────────

export type ScorerInnings = Pick<Tables['innings']['Row'],
  'id' | 'match_id' | 'innings_number' | 'batting_side' | 'status' | 'target' | 'bonus_runs' | 'is_dls' |
  'total_overs_override' | 'opening_striker_id' | 'opening_non_striker_id' | 'opening_bowler_id'>
/** A match_players row (real player_id, for amend_match_setup) with its public display name. */
export type ScorerMatchPlayer = Pick<Tables['match_players']['Row'],
  'id' | 'match_id' | 'side' | 'player_id' | 'opposition_player_id' | 'display_name' | 'batting_order' |
  'actual_batting_position' | 'is_captain' | 'is_keeper' | 'is_substitute'> & {
    name: string
    /** The opposition list entry's names (staff read), so an amend re-sends them exactly. */
    opposition_first_name?: string | null
    opposition_last_name?: string | null
  }

const SCORER_INNINGS_COLUMNS =
  'id, match_id, innings_number, batting_side, status, target, bonus_runs, is_dls, total_overs_override, ' +
  'opening_striker_id, opening_non_striker_id, opening_bowler_id'
const SCORER_PLAYER_COLUMNS =
  'id, match_id, side, player_id, opposition_player_id, display_name, batting_order, actual_batting_position, ' +
  'is_captain, is_keeper, is_substitute, opposition_players(first_name, last_name)'

/** Scorer/staff read of one match's innings and XIs (names follow the public junior display rule). */
export async function getScoringSetup(db: Db, matchId: string): Promise<{ innings: ScorerInnings[]; players: ScorerMatchPlayer[] }> {
  const [inn, mp, names] = await Promise.all([
    db.from('innings').select(SCORER_INNINGS_COLUMNS).eq('match_id', matchId).order('innings_number').range(0, 9),
    db.from('match_players').select(SCORER_PLAYER_COLUMNS).eq('match_id', matchId).order('side').order('batting_order').range(0, 99),
    db.from('public_match_players').select('id, display_name').eq('match_id', matchId).range(0, 99),
  ])
  const nameById = new Map((unwrap(names) as { id: string | null; display_name: string | null }[]).map((n) => [n.id, n.display_name]))
  type Row = Omit<ScorerMatchPlayer, 'name' | 'opposition_first_name' | 'opposition_last_name'>
    & { opposition_players: { first_name: string; last_name: string } | null }
  const players = (unwrap(mp) as unknown as Row[]).map(({ opposition_players: entry, ...p }) => ({
    ...p, name: nameById.get(p.id) ?? p.display_name ?? 'Player',
    opposition_first_name: entry?.first_name ?? null, opposition_last_name: entry?.last_name ?? null,
  }))
  return { innings: unwrap(inn) as unknown as ScorerInnings[], players }
}
