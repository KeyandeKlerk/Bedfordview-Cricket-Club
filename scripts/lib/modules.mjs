// scripts/lib/modules.mjs — which modules a client gets, from its manifest (roadmap 1.5).
//
// A bundle fills in every switch; anything the manifest states under `features` wins over the bundle.

/** Mirrors private.known_features() and lib/modules.ts (parity-tested). */
export const KNOWN_FEATURES = ['matches', 'scoring', 'professional_scoring', 'analytics', 'shop', 'memberships', 'juniors', 'team_management', 'media']

/** Mirrors private.module_needs() and `needs` in lib/modules.ts (parity-tested). @type {Record<string, string>} */
export const MODULE_NEEDS = { scoring: 'matches', professional_scoring: 'scoring', analytics: 'scoring', team_management: 'matches' }

/**
 * Modules that are on without what they need; the database refuses these.
 * @param {Record<string, boolean>} features
 */
export function missingNeeds(features) {
  return Object.entries(MODULE_NEEDS).filter(([k, n]) => features[k] === true && features[n] !== true).map(([key, needs]) => ({ key, needs }))
}

const SCORING = ['matches', 'scoring']
const SCHOOL = [...SCORING, 'team_management', 'juniors', 'media']
const CLUB = [...SCHOOL, 'memberships', 'shop']

/**
 * Named starting points.
 * @type {Record<string, string[]>}
 */
export const BUNDLES = {
  store: ['shop', 'memberships'],
  scoring: SCORING,
  school: SCHOOL,
  club: CLUB,
  club_pro: [...CLUB, 'professional_scoring', 'analytics'],
}

export const isBundle = (name) => typeof name === 'string' && Object.hasOwn(BUNDLES, name)

/**
 * Every module, on or off.
 * @param {{ bundle?: string, features?: Record<string, boolean> }} entitlements
 * @returns {Record<string, boolean>}
 */
export function resolveFeatures({ bundle, features = {} }) {
  const base = isBundle(bundle) ? BUNDLES[bundle] : []
  return Object.fromEntries(KNOWN_FEATURES.map((k) => [k, features[k] ?? base.includes(k)]))
}

/** What differs between a live client and its manifest. A module the client does not list is off. */
export function moduleChanges(live, wanted) {
  return KNOWN_FEATURES
    .map((key) => ({ key, from: live[key] === true, to: wanted[key] === true }))
    .filter((c) => c.from !== c.to)
}
