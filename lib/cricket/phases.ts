/**
 * Phase detection for the scorer shell.
 *
 * Extracted here so it can be unit-tested independently of React.
 */

import type { MatchPlayer } from './types'

export type Phase =
  | 'setup_teams'
  /** @deprecated removed with the team setup screen (Task 4) */
  | 'setup_bcc_xi'
  | 'setup_opp_xi'
  | 'captain_keeper'
  | 'toss'
  | 'select_openers'
  | 'scoring'
  | 'innings_break'
  | 'match_complete'

/** Minimal innings shape needed by detectPhase */
export interface InningsInfo {
  innings_number: number
  status: string
}

/**
 * Pure function — determines which UI phase the scorer should be in.
 *
 * @param matchPlayers  - all match_players rows for this match
 * @param innings       - the active innings row (null if none created yet)
 * @param ballCount     - number of ball_events in the active innings
 * @param ourSide       - which side is our club ('home' | 'away')
 */
export function detectPhase(
  matchPlayers: MatchPlayer[],
  innings: InningsInfo | null,
  ballCount: number,
  ourSide: 'home' | 'away'
): Phase {
  // Short-circuit: an in_progress innings means ALL squad setup steps are done.
  // Prevents false reversion to setup_teams when match_players loads incompletely
  // on page re-entry (e.g. transient RLS/auth state, slow network).
  if (innings && innings.status === 'in_progress') {
    if (ballCount > 0) return 'scoring'
    return 'select_openers' // innings started but 0 balls — openers not yet chosen
  }

  const oppSide = ourSide === 'home' ? 'away' : 'home'
  const bcc = matchPlayers.filter(p => p.side === ourSide)
  const opp = matchPlayers.filter(p => p.side === oppSide)

  // One team-setup screen: both XIs with a captain and keeper each.
  if (
    bcc.length < 11 || opp.length < 11 ||
    !bcc.some(p => p.is_captain) || !bcc.some(p => p.is_keeper) ||
    !opp.some(p => p.is_captain) || !opp.some(p => p.is_keeper)
  ) return 'setup_teams'
  if (!innings) return 'toss'
  if (innings.status === 'completed' || innings.status === 'declared') {
    return innings.innings_number >= 2 ? 'match_complete' : 'innings_break'
  }
  if (ballCount === 0) return 'select_openers'
  return 'scoring'
}
