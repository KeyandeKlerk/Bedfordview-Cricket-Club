// POPIA (P4-2): the privacy-notice version members accept, and the consent kinds the app records. Bump the version
// when the notice text on /privacy changes; members are then asked to accept the new one on /dashboard/privacy.

export const PRIVACY_NOTICE_VERSION = '2026-12'

export type ConsentKind = 'privacy_notice' | 'guardian_consent' | 'photo' | 'marketing'

/** The consents, in the words of a club or a school (`org`, from useWords). */
export const consentCopy = (org: string): Record<ConsentKind, { label: string; help: string }> => ({
  privacy_notice: { label: 'Privacy notice', help: 'I have read the privacy notice.' },
  guardian_consent: {
    label: 'Parent or guardian consent',
    help: `As parent or guardian, I consent to the ${org} processing this child’s information to run their cricket.`,
  },
  photo: { label: 'Photos', help: `The ${org} may publish photos and videos (match reports, gallery, social media).` },
  marketing: { label: 'News by email', help: 'Send newsletters and event news (not needed for match or order emails).' },
})

type ConsentRow = { kind: string; version: string; withdrawn_at: string | null; given_at: string }

/** The current (latest, not withdrawn) consent of a kind, or null. */
export function currentConsent<T extends ConsentRow>(rows: T[], kind: ConsentKind): T | null {
  return rows
    .filter((r) => r.kind === kind && !r.withdrawn_at)
    .sort((a, b) => b.given_at.localeCompare(a.given_at))[0] ?? null
}

/** Whether the privacy notice needs (re-)accepting: never accepted, withdrawn, or an older version. */
export function privacyNoticeDue(rows: ConsentRow[]): boolean {
  return currentConsent(rows, 'privacy_notice')?.version !== PRIVACY_NOTICE_VERSION
}
