import type { Feature } from '@/lib/db/club'

/** Every plan feature the app knows. Must match `private.known_features()` (P3 entitlements migration). */
export const FEATURES: readonly Feature[] = ['professional_scoring', 'analytics', 'shop', 'juniors']

export const FEATURE_LABELS: Record<Feature, string> = {
  professional_scoring: 'Professional scoring',
  analytics: 'Analytics',
  shop: 'Shop & memberships',
  juniors: 'Junior players',
}

/** What a member or visitor sees when a feature is off: no plan or upgrade language. */
export const FEATURE_NEUTRAL: Record<Feature, string> = {
  professional_scoring: 'Professional scoring isn’t available.',
  analytics: 'Analytics aren’t available.',
  shop: 'The shop isn’t available. Please check back later or contact the club.',
  juniors: 'Junior profiles aren’t available at this club.',
}

/** The operator's contact for plan changes (per deployment); null when unset. */
export function operatorContactEmail(): string | null {
  const v = process.env.NEXT_PUBLIC_OPERATOR_CONTACT_EMAIL?.trim()
  return v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null
}

/** mailto link asking the operator to add a feature; null without an operator email. */
export function upgradeMailto(feature: Feature, clubName: string, email = operatorContactEmail()): string | null {
  if (!email) return null
  const subject = `Add ${FEATURE_LABELS[feature]} for ${clubName}`
  return `mailto:${email}?subject=${encodeURIComponent(subject)}`
}
