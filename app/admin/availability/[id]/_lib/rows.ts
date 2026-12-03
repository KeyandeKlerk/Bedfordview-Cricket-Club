import { STATUS_ORDER } from './types'
import type { ActivePlayer, AvailabilityResponse, AvailStatus, PlayerRow } from './types'

/** Merge all active players with their response (if any), sorted by status. */
export function buildPlayerRows(allPlayers: ActivePlayer[], responses: AvailabilityResponse[]) {
  const playerRows: PlayerRow[] = allPlayers.map(player => {
    const response = responses.find(r => r.player_id === player.id) ?? null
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
