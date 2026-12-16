import type { Competition } from '@/lib/db/club'

export const FRIENDLY = 'friendly'

export interface FriendlyConditions { overs: number; players: number; maxOvers: number | null; lastManStands: boolean }

/** What a new fixture plays under: its competition's conditions, or a friendly's own. */
export function playingConditions(competition: Competition | null, friendly: FriendlyConditions) {
  return competition ? {
    match_format: competition.match_format,
    overs_per_innings: competition.overs_per_innings,
    xi_size: competition.xi_size,
    last_man_stands: competition.last_man_stands,
    max_overs_per_bowler: competition.max_overs_per_bowler,
  } : {
    match_format: friendly.overs === 20 ? 't20' as const : 'club' as const,
    overs_per_innings: friendly.overs,
    xi_size: friendly.players,
    last_man_stands: friendly.lastManStands,
    max_overs_per_bowler: friendly.maxOvers,
  }
}
