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
