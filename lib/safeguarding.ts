// lib/safeguarding.ts — labels and status helpers for the safeguarding register (P4-15). Status itself is computed in the
// database (private.safeguarding_build); these only present it.

export const CHECK_TYPES = ['police_clearance', 'nrso', 'child_protection_register', 'first_aid', 'coaching_accreditation'] as const
export type CheckType = (typeof CHECK_TYPES)[number]
export type SafeguardingStatus = 'valid' | 'expiring' | 'expired' | 'missing'

export const CHECK_LABELS: Record<CheckType, string> = {
  police_clearance: 'Police clearance certificate',
  nrso: 'National Register for Sex Offenders (NRSO) check',
  child_protection_register: 'Child Protection Register (Part B) check',
  first_aid: 'First aid certificate',
  coaching_accreditation: 'Coaching accreditation',
}

export const STATUS_LABELS: Record<SafeguardingStatus, string> = {
  valid: 'Valid', expiring: 'Expiring soon', expired: 'Expired', missing: 'Missing',
}

export function checkLabel(t: string): string {
  return CHECK_LABELS[t as CheckType] ?? t
}

/** Whether the person may be shown as cleared for junior coaching (valid or merely expiring). */
export function isClear(status: SafeguardingStatus): boolean {
  return status === 'valid' || status === 'expiring'
}
