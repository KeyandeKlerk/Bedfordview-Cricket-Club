export type BannerKind = 'past_due' | 'suspended'
export type Banner = { kind: BannerKind; message: string }

/**
 * Which club-status banner (if any) to show.
 * - suspended: every signed-in user sees the read-only note.
 * - past_due: admins only, with the grace deadline when known.
 */
export function selectBanner(
  who: { signedIn: boolean; isAdmin: boolean },
  ent: { billing_status: string; grace_ends_at: string | null } | null,
): Banner | null {
  if (!who.signedIn || !ent) return null
  if (ent.billing_status === 'suspended') return { kind: 'suspended', message: 'This club is read-only' }
  if (ent.billing_status === 'past_due' && who.isAdmin) {
    const on = ent.grace_ends_at
      ? new Date(ent.grace_ends_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      : null
    return {
      kind: 'past_due',
      message: on ? `Payment overdue — the club becomes read-only on ${on}` : 'Payment overdue — the club will become read-only soon',
    }
  }
  return null
}

export type ClubState = 'ok' | 'past_due' | 'suspended'
export type ClubStatus = { state: ClubState; graceEndsAt: string | null; readOnly: boolean }

export const CLUB_OK: ClubStatus = { state: 'ok', graceEndsAt: null, readOnly: false }
export const READ_ONLY_HINT = 'The club is read-only right now'

/** Club status for the signed-in user (anon -> ok). Only `suspended` makes the app read-only. */
export function clubStatusFrom(
  signedIn: boolean,
  ent: { billing_status: string; grace_ends_at: string | null } | null,
): ClubStatus {
  if (!signedIn || !ent) return CLUB_OK
  if (ent.billing_status === 'suspended') return { state: 'suspended', graceEndsAt: ent.grace_ends_at, readOnly: true }
  if (ent.billing_status === 'past_due') return { state: 'past_due', graceEndsAt: ent.grace_ends_at, readOnly: false }
  return CLUB_OK
}
