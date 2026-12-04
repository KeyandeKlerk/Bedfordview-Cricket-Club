export type MfaStep = 'done' | 'verify' | 'enrol'

/** Which screen /admin/mfa shows, from the current AAL and the user's TOTP factors. */
export function mfaStep(
  aal: { currentLevel: string | null },
  totpFactors: { id: string; status: string }[],
): MfaStep {
  if (aal.currentLevel === 'aal2') return 'done'
  return totpFactors.some((f) => f.status === 'verified') ? 'verify' : 'enrol'
}

/** Only holders of a raw admin or shop role row may enrol/verify a TOTP factor here. */
export function canUseMfaScreen(roles: readonly string[]): boolean {
  return roles.includes('admin') || roles.includes('shop')
}

/**
 * After a password sign-in: send the user to the code screen when they hold an admin or shop role and their account
 * has a verified factor the session has not used yet (nextLevel aal2). Without this an admin signed in with only a
 * password sees the member site: my_capabilities() withholds admin/shop below aal2, so nothing points at /admin/mfa.
 */
export function needsMfaAfterLogin(
  aal: { currentLevel: string | null; nextLevel: string | null },
  roles: readonly string[],
): boolean {
  return aal.currentLevel !== 'aal2' && aal.nextLevel === 'aal2' && canUseMfaScreen(roles)
}

/** Where login sends a user who must enter their code: /admin/mfa, carrying an explicit ?next= only. */
export function mfaPathAfterLogin(next: string | null): string {
  return next ? `/admin/mfa?next=${encodeURIComponent(next)}` : '/admin/mfa'
}

/** Unverified factors older than this are abandoned enrolments and may be removed. */
export const STALE_FACTOR_MS = 10 * 60 * 1000

export function isStaleFactor(f: { status: string; created_at?: string }, now = Date.now()): boolean {
  if (f.status === 'verified') return false
  const t = f.created_at ? Date.parse(f.created_at) : NaN
  return Number.isFinite(t) && now - t > STALE_FACTOR_MS
}

/**
 * Abandoned TOTP enrolments to remove before enrolling again. Pass listFactors().all: its `.totp` list holds
 * only verified factors, so unverified ones are invisible there.
 */
export function staleTotpFactors<F extends { factor_type: string; status: string; created_at?: string }>(all: readonly F[], now = Date.now()): F[] {
  return all.filter((f) => f.factor_type === 'totp' && isStaleFactor(f, now))
}

/**
 * A unique name per enrolment: Supabase refuses a second factor with the same friendly name (including the
 * default empty one), which would block re-enrolling while an earlier attempt is still unverified.
 */
export function enrolFriendlyName(now = Date.now()): string {
  return `Authenticator ${new Date(now).toISOString()}`
}
