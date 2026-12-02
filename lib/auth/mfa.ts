export type MfaStep = 'done' | 'verify' | 'enrol'

/** Which screen /admin/mfa shows, from the current AAL and the user's TOTP factors. */
export function mfaStep(
  aal: { currentLevel: string | null },
  totpFactors: { id: string; status: string }[],
): MfaStep {
  if (aal.currentLevel === 'aal2') return 'done'
  return totpFactors.some((f) => f.status === 'verified') ? 'verify' : 'enrol'
}
