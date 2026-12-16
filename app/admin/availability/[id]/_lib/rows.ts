import { STATUS_ORDER } from './types'
import type { ActivePlayer, AvailabilityResponse, AvailStatus, PlayerRow } from './types'

/**
 * The answer that counts for a player: with a match, their answer for that match, else their whole-window answer
 * (`match_id` null); without a match, only the whole-window answer.
 */
export function effectiveResponse(responses: AvailabilityResponse[], playerId: string, matchId: string | null): AvailabilityResponse | null {
  const mine = responses.filter(r => r.player_id === playerId)
  const own = matchId ? mine.find(r => r.match_id === matchId) : undefined
  return own ?? mine.find(r => r.match_id == null) ?? null
}

/**
 * Who the coach sees for a request: the players it asked who can answer (their own login, or a guardian's), and anyone
 * who answered anyway. `asked` null = everyone.
 */
export function listedPlayers<T extends { id: string; user_id: string | null }>(
  pool: T[], by: { asked: Set<string> | null; guarded: Set<string>; answered: Set<string> },
): T[] {
  return pool.filter(p => by.answered.has(p.id) || ((!by.asked || by.asked.has(p.id)) && (!!p.user_id || by.guarded.has(p.id))))
}

/** Merge all active players with their response for the match (if any), sorted by status. */
export function buildPlayerRows(allPlayers: ActivePlayer[], responses: AvailabilityResponse[], matchId: string | null = null) {
  const playerRows: PlayerRow[] = allPlayers.map(player => {
    const response = effectiveResponse(responses, player.id, matchId)
    const status: AvailStatus = response ? response.status : 'no_response'
    return { player, response, status }
  })

  // Sort: available → tentative → no_response → unavailable
  const sortedRows = [...playerRows].sort((a, b) => {
    return STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)
  })

  return { playerRows, sortedRows }
}

export function countStatuses(playerRows: PlayerRow[]) {
  return {
    available:   playerRows.filter(r => r.status === 'available').length,
    unavailable: playerRows.filter(r => r.status === 'unavailable').length,
    tentative:   playerRows.filter(r => r.status === 'tentative').length,
    no_response: playerRows.filter(r => r.status === 'no_response').length,
  }
}
