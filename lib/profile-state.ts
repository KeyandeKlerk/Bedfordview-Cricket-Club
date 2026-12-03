export type ProfileCardState = 'create' | 'awaiting_approval' | 'none'

/**
 * Dashboard "Create my player profile" card.
 * - create: no linked player and no pending claim.
 * - awaiting_approval: the user's own player exists but is not active yet.
 * - none: a linked active player, or a claim is already pending review.
 */
export function profileCardState(input: {
  playerId: string | null
  playerActive: boolean | null
  hasPendingClaim: boolean
}): ProfileCardState {
  if (input.playerId) return input.playerActive === false ? 'awaiting_approval' : 'none'
  return input.hasPendingClaim ? 'none' : 'create'
}

/** Whether a dependant is waiting for the club to activate them. */
export function isAwaitingApproval(p: { is_active: boolean; archived_at: string | null }): boolean {
  return !p.is_active && !p.archived_at
}

/** Client-side mirror of the server's 18+ rule so the form can fail fast; the server stays authoritative. */
export function isAdultDob(dob: string, today: Date = new Date()): boolean {
  const d = new Date(dob)
  if (Number.isNaN(d.getTime())) return false
  const cutoff = new Date(Date.UTC(today.getUTCFullYear() - 18, today.getUTCMonth(), today.getUTCDate()))
  return d.getTime() <= cutoff.getTime()
}
