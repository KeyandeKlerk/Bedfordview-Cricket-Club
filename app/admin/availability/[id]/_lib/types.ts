import type { Player } from '@/lib/db/people'
import type { AvailabilityWindow as WindowRow, PlayerAvailability } from '@/lib/db/availability'

export type AvailabilityWindow = WindowRow & { season: { name: string } | null }

export interface AvailabilityResponse extends Omit<PlayerAvailability, 'status'> {
  status: 'available' | 'unavailable' | 'tentative'
}

/** `unreachable`: asked, but with no login or guardian to answer. */
export type ActivePlayer = Pick<Player, 'id' | 'first_name' | 'last_name'> & { unreachable?: boolean }

export interface Match {
  id: string
  match_date: string
  team: { id: string; name: string; category: string }
  competition: { name: string } | null
  opponent: { canonical_name: string } | null
}

export type AvailStatus = 'available' | 'unavailable' | 'tentative' | 'no_response'

export interface PlayerRow {
  player: ActivePlayer
  response: AvailabilityResponse | null
  status: AvailStatus
}

// ── Helpers ──────────────────────────────────────────────────────────────────

export const STATUS_ORDER: AvailStatus[] = ['available', 'tentative', 'no_response', 'unavailable']

export const STATUS_META: Record<AvailStatus, { label: string; badgeClass: string; avatarColor: string }> = {
  available:    { label: 'Available',    badgeClass: 'badge-green',   avatarColor: 'rgba(34,197,94,0.15)' },
  tentative:    { label: 'Tentative',    badgeClass: 'badge-gold',    avatarColor: 'rgba(245,158,11,0.15)' },
  no_response:  { label: 'No response',  badgeClass: 'badge-muted',   avatarColor: 'rgba(59,130,246,0.07)' },
  unavailable:  { label: 'Unavailable',  badgeClass: 'badge-red',     avatarColor: 'rgba(239,68,68,0.1)' },
}
