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

/** Senior competitions field adults, junior competitions field juniors (the save_selection RPC enforces the same). */
export function eligibleForCategory(p: { is_junior: boolean }, category: string | null | undefined): boolean {
  return p.is_junior === (category === 'junior')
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
