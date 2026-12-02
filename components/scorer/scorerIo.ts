import type { BallEvent, DismissalType, MatchPlayer } from '@/lib/cricket/types'
import type { BallInput, BallRow, ScorerMatchPlayer, XiEntry, XiInput } from '@/lib/db/scoring'
import type { DbError } from '@/lib/db/errors'
import type { QueuedBall } from '@/lib/offline/queue'

/** Retirements / timed out are non-deliveries on the server (as are penalties). */
const NON_DELIVERY_DISMISSALS: DismissalType[] = ['retired_hurt', 'retired_out', 'timed_out']

/** A server ball_events row as the engine's BallEvent (same columns; enums typed as text by the generator). */
export function rowToBall(row: BallRow): BallEvent {
  return row as unknown as BallEvent
}

/** The record_ball payload for a client ball: server-owned columns (sequence/over/ball/match/created) dropped. */
export function toBallInput(b: BallEvent): BallInput {
  const isNonDelivery = b.extras_type === 'penalty' || (b.dismissal_type != null && NON_DELIVERY_DISMISSALS.includes(b.dismissal_type))
  const input: BallInput = {
    id: b.id,
    innings_id: b.innings_id,
    batter_id: b.batter_id,
    non_striker_id: b.non_striker_id,
    bowler_id: b.bowler_id,
    runs_off_bat: b.runs_off_bat,
    extras_type: b.extras_type,
    extras_runs: b.extras_runs,
    is_boundary_four: b.is_boundary_four,
    is_boundary_six: b.is_boundary_six,
    is_non_delivery: isNonDelivery,
    dismissal_type: b.dismissal_type,
    dismissed_player_id: b.dismissed_player_id,
    fielder_id: b.fielder_id,
    fielder_substitute_name: b.fielder_substitute_name,
    fielder2_id: b.fielder2_id ?? null,
    fielder2_substitute_name: b.fielder2_substitute_name ?? null,
    penalty_reason: b.penalty_reason,
    penalty_to_fielding: b.penalty_to_fielding,
    commentary: b.commentary,
  }
  for (const k of ANNOTATION_KEYS) {
    const v = b[k]
    if (v != null) (input as Record<string, unknown>)[k] = v
  }
  return input
}

export const ANNOTATION_KEYS = [
  'wagon_x', 'wagon_y', 'pitch_length', 'pitch_line', 'shot_type', 'bowling_type', 'execution_quality', 'decision_quality',
] as const

/** A queued (not yet synced) ball for display: its expected sequence stands in for the server's. */
export function queuedToBall(q: QueuedBall, matchId: string): BallEvent {
  return {
    ...(q.ball as unknown as BallEvent),
    match_id: matchId,
    sequence_number: q.expectedSequence,
    over_number: 0,
    ball_in_over: 0,
    created_at: new Date(q.enqueuedAt).toISOString(),
  }
}

/** A failure that is (most likely) the network rather than the server refusing the ball. */
export function isNetworkError(e: DbError): boolean {
  return e.code === 'UNKNOWN'
}

/** Server XI row → the scorer's MatchPlayer shape (opposition named by display_name). */
export function toScorerPlayer(p: ScorerMatchPlayer): MatchPlayer {
  return {
    id: p.id,
    match_id: p.match_id,
    player_id: p.player_id,
    opposition_name: p.player_id ? null : (p.display_name ?? p.name),
    side: p.side,
    batting_position: p.batting_order,
    actual_batting_position: p.actual_batting_position,
    is_captain: p.is_captain,
    is_keeper: p.is_keeper,
  }
}

/**
 * One side's start_match / amend_match_setup payload from the (draft or server) XI, in batting order;
 * `{short_side: true, players}` when the side plays short (2 to xi_size players).
 */
export function xiFor(players: MatchPlayer[], side: 'home' | 'away', shortSide = false): XiInput {
  const entries = players
    .filter((p) => p.side === side)
    .sort((a, b) => (a.batting_position ?? 99) - (b.batting_position ?? 99))
    .map((p, i): XiEntry => ({
      ...(p.player_id ? { player_id: p.player_id } : { name: p.opposition_name ?? '' }),
      is_captain: p.is_captain,
      is_keeper: p.is_keeper,
      batting_order: p.batting_position ?? i + 1,
    }))
  return shortSide ? { short_side: true, players: entries } : entries
}

/** Maps a (draft) match player id to the server row in the same slot (side + batting order). */
export function remapId(id: string | null, from: MatchPlayer[], to: MatchPlayer[]): string | null {
  if (!id) return null
  const p = from.find((x) => x.id === id)
  if (!p) return id
  return to.find((x) => x.side === p.side && x.batting_position === p.batting_position)?.id ?? null
}

/** The reason end_innings records when an innings reaches its natural end. */
export function naturalEndReason(targetReached: boolean, allOut: boolean): string {
  if (targetReached) return 'Target reached'
  if (allOut) return 'All out'
  return 'Overs complete'
}
