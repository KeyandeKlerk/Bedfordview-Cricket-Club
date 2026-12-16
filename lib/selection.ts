export type PickCandidate = {
  id: string
  is_junior: boolean
  selected: boolean
  position: number | null
  role?: string
  /** True when the player holds an active membership. */
  is_member: boolean
  override_reason: string | null
}

/** Adults never play for a junior team; juniors may play for a senior one (the save_selection RPC enforces the same). */
export function eligibleForCategory(p: { is_junior: boolean }, category: string | null | undefined): boolean {
  return p.is_junior || category !== 'junior'
}

/** A junior in a senior match. */
export function playsUp(p: { is_junior: boolean }, category: string | null | undefined): boolean {
  return p.is_junior && category !== 'junior'
}

/** Whether this selection involves juniors: the coach's own safeguarding checks matter. */
export function picksJuniors(category: string | null | undefined, players: { is_junior: boolean; selected: boolean }[]): boolean {
  return category === 'junior' || players.some((p) => p.selected && p.is_junior)
}

const AVAIL_ORDER: Record<string, number> = { available: 0, tentative: 1, no_response: 2, unavailable: 3 }
type PoolPlayer = { in_squad: boolean; selected: boolean; avail_status: string; last_name: string }
/** The selection list: the team's squad, then everyone else; in each, picked players, then by availability and name. */
export function comparePool(a: PoolPlayer, b: PoolPlayer): number {
  return Number(b.in_squad) - Number(a.in_squad) || Number(b.selected) - Number(a.selected)
    || AVAIL_ORDER[a.avail_status] - AVAIL_ORDER[b.avail_status] || a.last_name.localeCompare(b.last_name)
}

/** A pick needs a typed reason when memberships are required and the player has none (blank reasons do not count). */
export function needsMembershipOverride(requireMembership: boolean, p: Pick<PickCandidate, 'is_member' | 'override_reason'>): boolean {
  return requireMembership && !p.is_member && !(p.override_reason ?? '').trim()
}

/** Ids of selected players that still lack a required membership override reason. */
export function missingOverrides(requireMembership: boolean, players: PickCandidate[]): string[] {
  return players.filter((p) => p.selected && needsMembershipOverride(requireMembership, p)).map((p) => p.id)
}

/** RPC payload: selected players ordered by position, renumbered 1..n, reasons trimmed (blank -> null). */
export function buildPicks(players: PickCandidate[]): { player_id: string; position: number; role: 'player'; override_reason: string | null }[] {
  return players
    .filter((p) => p.selected)
    .sort((a, b) => (a.position ?? 99) - (b.position ?? 99))
    .map((p, i) => ({
      player_id: p.id,
      position: i + 1,
      role: 'player' as const,
      override_reason: (p.override_reason ?? '').trim() || null,
    }))
}
