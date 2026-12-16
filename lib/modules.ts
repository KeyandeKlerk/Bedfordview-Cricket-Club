// lib/modules.ts: the modules a club can have (roadmap: docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md).
// Keys must match `private.known_features()` and scripts/lib/modules.mjs KNOWN_FEATURES (parity-tested). Which ones are
// on comes from `enabled_modules()`: useModules() in client components, getEnabledModules() on the server.

export type ModuleKey = 'matches' | 'scoring' | 'professional_scoring' | 'analytics' | 'shop' | 'memberships' | 'juniors' | 'team_management' | 'media'

/** The modules that are on; null when the list could not be read. */
export type EnabledModules = readonly ModuleKey[] | null

/**
 * `neutral` is what a member or visitor sees when the module is off: no plan or upgrade language. `needs` = cannot be on
 * without that one (the database refuses it), so checking the module itself is enough.
 */
export const MODULES: readonly { key: ModuleKey; label: string; neutral: string; needs?: ModuleKey }[] = [
  { key: 'matches', label: 'Matches', neutral: 'Fixtures and results aren’t available at this club.' },
  { key: 'scoring', label: 'Scoring and statistics', neutral: 'Live scoring and statistics aren’t available at this club.', needs: 'matches' },
  { key: 'professional_scoring', label: 'Professional scoring', neutral: 'Professional scoring isn’t available.', needs: 'scoring' },
  { key: 'analytics', label: 'Analytics', neutral: 'Analytics aren’t available.', needs: 'scoring' },
  { key: 'shop', label: 'Shop', neutral: 'The shop isn’t available. Please check back later or contact the club.' },
  { key: 'memberships', label: 'Memberships', neutral: 'Memberships aren’t available online. Please contact the club.' },
  { key: 'juniors', label: 'Junior players', neutral: 'Junior profiles aren’t available at this club.' },
  { key: 'team_management', label: 'Team management', neutral: 'Availability and team selection aren’t available at this club.', needs: 'matches' },
  { key: 'media', label: 'News & gallery', neutral: 'News and photos aren’t available at this club.' },
]

/** Anything that takes orders: the shop page, products, orders and bank details serve both. */
export const SELLING: readonly ModuleKey[] = ['shop', 'memberships']

/**
 * Whether to show something that belongs to `key` (undefined = belongs to no module; a list = any one of them). An unreadable list shows
 * everything: a failed read must not empty the site, and the database refuses what is off anyway.
 */
export function moduleOn(enabled: EnabledModules, key: ModuleKey | readonly ModuleKey[] | undefined): boolean {
  if (!key || !enabled) return true
  return typeof key === 'string' ? enabled.includes(key) : key.some(k => enabled.includes(k))
}

const byKey = (key: ModuleKey) => MODULES.find(m => m.key === key)!

export function moduleLabel(key: ModuleKey): string {
  return byKey(key).label
}

export function moduleNeutral(key: ModuleKey): string {
  return byKey(key).neutral
}

/** The operator's contact for plan changes (per deployment); null when unset. */
export function operatorContactEmail(): string | null {
  const v = process.env.NEXT_PUBLIC_OPERATOR_CONTACT_EMAIL?.trim()
  return v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null
}

/** mailto link asking the operator to add a module; null without an operator email. */
export function upgradeMailto(key: ModuleKey, clubName: string, email = operatorContactEmail()): string | null {
  if (!email) return null
  const subject = `Add ${moduleLabel(key)} for ${clubName}`
  return `mailto:${email}?subject=${encodeURIComponent(subject)}`
}
