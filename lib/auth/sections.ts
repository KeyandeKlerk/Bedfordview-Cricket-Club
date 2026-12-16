import type { Capability } from '@/lib/db/types'
import { moduleOn, SELLING, type EnabledModules, type ModuleKey } from '@/lib/modules'

export type AdminSection = {
  key: string
  label: string
  href: string
  /** Capability that grants the section (admin implies all). */
  capability: Capability
  /** Path prefixes that belong to the section; longest match wins. */
  prefixes: string[]
  /** Extra capabilities allowed on the section's own `href` page only (not its sub-paths). */
  listCapabilities?: Capability[]
  /** The module the section belongs to: it leaves the nav when that is off. */
  module?: ModuleKey | readonly ModuleKey[]
}

const s = (key: string, label: string, capability: Capability, href = `/admin/${key}`, prefixes = [href]): AdminSection =>
  ({ key, label, href, capability, prefixes })

export const ADMIN_SECTIONS: AdminSection[] = [
  s('users', 'Accounts', 'admin'),
  s('settings', 'Settings', 'admin'),
  s('setup', 'Setup', 'admin'),
  { ...s('seasons', 'Seasons', 'admin'), module: 'matches' },
  { ...s('teams', 'Teams', 'admin'), module: 'matches' },
  { ...s('competitions', 'Competitions', 'admin'), module: 'matches' },
  { ...s('grounds', 'Grounds', 'admin'), module: 'matches' },
  { ...s('opponents', 'Opponents', 'admin'), module: 'matches' },
  { ...s('news', 'News', 'admin'), module: 'media' },
  s('audit', 'Audit log', 'admin'),
  s('enquiries', 'Enquiries', 'admin'),
  { ...s('safeguarding', 'Safeguarding', 'admin'), module: 'juniors' },
  s('players', 'Players', 'coach'),
  { ...s('squads', 'Squads', 'coach'), module: 'team_management' },
  { ...s('availability', 'Availability', 'coach'), module: 'team_management' },
  { ...s('gallery', 'Gallery', 'coach'), module: 'media' },
  // Selection lives under /admin/matches/[id]/select; it has no nav entry of its own.
  { key: 'selection', label: 'Selection', href: '/admin/matches', capability: 'coach', prefixes: ['/admin/matches/*/select'] },
  // Scorers may open the matches list itself (their entry point to scoring), but not /new or /select.
  { ...s('matches', 'Matches', 'coach'), listCapabilities: ['scorer'], module: 'matches' },
  // Scoring shares the matches list as its entry point.
  { key: 'scoring', label: 'Scoring', href: '/admin/matches', capability: 'scorer', prefixes: ['/admin/matches/*/score'], module: 'scoring' },
  { ...s('orders', 'Orders', 'shop'), module: SELLING },
  { ...s('products', 'Products', 'shop'), module: SELLING },
  { ...s('memberships', 'Memberships', 'shop'), module: 'memberships' },
]

export function hasCap(caps: readonly Capability[], c: Capability): boolean {
  return caps.includes('admin') || caps.includes(c)
}

export function sectionsFor(caps: readonly Capability[]): AdminSection[] {
  return ADMIN_SECTIONS.filter((x) => hasCap(caps, x.capability))
}

/**
 * Sections to show in the nav: permitted ones whose module is on, one entry per href (scorers see "Scoring" for
 * /admin/matches). `hasOrders` keeps Orders while nothing is sold, so orders already placed can be finished or refunded.
 */
export function navSectionsFor(caps: readonly Capability[], enabled: EnabledModules = null, opts: { hasOrders?: boolean } = {}): AdminSection[] {
  const seen = new Set<string>()
  return sectionsFor(caps)
    .filter((x) => x.key !== 'selection' && (moduleOn(enabled, x.module) || (x.key === 'orders' && !!opts.hasOrders)))
    .filter((x) => {
    if (seen.has(x.href)) return false
    seen.add(x.href)
    return true
  })
}

function matches(prefix: string, path: string): boolean {
  const re = new RegExp('^' + prefix.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+') + '(/|$)')
  return re.test(path)
}

function strip(path: string): string {
  return path.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/'
}

/** The section a path belongs to (most specific prefix), or null for /admin and /admin/mfa etc. */
export function sectionForPath(pathname: string): AdminSection | null {
  const path = strip(pathname)
  let best: { sec: AdminSection; len: number } | null = null
  for (const sec of ADMIN_SECTIONS) {
    for (const p of sec.prefixes) {
      if (matches(p, path) && (!best || p.length > best.len)) best = { sec, len: p.length }
    }
  }
  return best?.sec ?? null
}

/** Whether the caps may open this path. Unmapped admin paths (hub, /admin/mfa, profile) are open to any signed-in user. */
export function canAccessPath(caps: readonly Capability[], pathname: string): boolean {
  const sec = sectionForPath(pathname)
  if (!sec || hasCap(caps, sec.capability)) return true
  return strip(pathname) === sec.href && (sec.listCapabilities ?? []).some((c) => hasCap(caps, c))
}

/**
 * True when the user holds a raw admin/shop role, the club requires MFA, the session is below aal2 and the
 * path is an admin/shop-gated page. The hub counts for admins and for shop-only users (not for shop + coach/scorer,
 * who can use it at aal1). /admin/mfa itself is always allowed.
 */
export function mfaRedirectNeeded(a: { roles: readonly string[]; path: string; requireMfa: boolean; aal: string | null }): boolean {
  if (!a.requireMfa || a.aal === 'aal2') return false
  const path = strip(a.path)
  if (path === '/admin/mfa' || path.startsWith('/admin/mfa/')) return false
  if (a.roles.includes('admin')) return true
  if (!a.roles.includes('shop')) return false
  const sec = sectionForPath(path)
  if (sec) return sec.capability === 'shop'
  // The hub: a shop user who also holds a capability that works at aal1 (coach/scorer) can use the hub as is,
  // so MFA is not forced there (the shop sections themselves still redirect through guardSection).
  return path === '/admin' && !a.roles.some((r) => r === 'coach' || r === 'scorer')
}
