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
  available:    { label: 'Available',    badgeClass: 'badge-green',   avatarColor: 'rgb(var(--c-green) / 0.15)' },
  tentative:    { label: 'Tentative',    badgeClass: 'badge-gold',    avatarColor: 'rgb(var(--c-gold) / 0.15)' },
  no_response:  { label: 'No response',  badgeClass: 'badge-muted',   avatarColor: 'rgb(var(--c-blue-mid) / 0.07)' },
  unavailable:  { label: 'Unavailable',  badgeClass: 'badge-red',     avatarColor: 'rgb(var(--c-red) / 0.1)' },
}
