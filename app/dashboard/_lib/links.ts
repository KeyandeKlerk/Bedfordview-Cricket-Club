import { moduleOn, SELLING, type EnabledModules, type ModuleKey } from '@/lib/modules'
import { wordsFor, type Words } from '@/lib/wording'

export type DashboardLink = { href: string; icon: string; label: string; sub: string; module?: ModuleKey }

export function getAdminLinks(enabled: EnabledModules, w: Words = wordsFor('club')): DashboardLink[] {
  const links: DashboardLink[] = [
    { href: '/admin/matches',      icon: '⚡', label: 'Matches',      sub: moduleOn(enabled, 'scoring') ? 'Manage, score & create' : 'Fixtures & results', module: 'matches' },
    { href: '/admin/availability', icon: '📅', label: 'Availability', sub: 'Windows & selection', module: 'team_management' },
    { href: '/admin/news',         icon: '📰', label: 'News',         sub: 'Articles & match reports', module: 'media' },
    { href: '/admin/players',      icon: '👤', label: w.People,      sub: 'Squad, accounts & roles' },
    { href: '/admin/seasons',      icon: '📆', label: 'Seasons',      sub: 'Manage seasons', module: 'matches' },
    { href: '/admin/opponents',    icon: '🏏', label: 'Opponents',    sub: 'The sides you play', module: 'matches' },
    { href: '/admin/grounds',      icon: '📍', label: 'Grounds',      sub: 'Match venues', module: 'matches' },
    { href: '/admin/teams',        icon: '👥', label: 'Teams',        sub: 'The sides you put out', module: 'matches' },
    { href: '/admin/competitions', icon: '🏆', label: 'Competitions', sub: 'Leagues & cups', module: 'matches' },
    { href: '/admin/safeguarding', icon: '🛡️', label: 'Safeguarding', sub: 'Coach & volunteer checks', module: 'juniors' },
    { href: '/admin/settings',     icon: '🎨', label: 'Branding',     sub: 'Logo, colours & name'    },
    { href: '/stats?view=analysis', icon: '📈', label: 'Analytics', sub: 'Season & match analytics', module: 'analytics' },
  ]
  return links.filter(l => moduleOn(enabled, l.module))
}

export function getScorerLinks(enabled: EnabledModules): DashboardLink[] {
  const links: DashboardLink[] = [
    { href: '/admin/matches',      icon: '⚡', label: 'Matches',      sub: moduleOn(enabled, 'scoring') ? 'View & score matches' : 'Fixtures & results', module: 'matches' },
    { href: '/admin/availability', icon: '📅', label: 'Availability', sub: 'Windows & selection', module: 'team_management' },
  ]
  return links.filter(l => moduleOn(enabled, l.module))
}

/** With the shop and memberships off only Orders stays, and only if there are any orders. */
export function getShopLinks(enabled: EnabledModules, opts: { hasOrders?: boolean } = {}): DashboardLink[] {
  const orders = { href: '/admin/orders', icon: '📦', label: 'Orders', sub: 'Manage orders' }
  if (moduleOn(enabled, SELLING)) return [orders, { href: '/admin/products', icon: '🛒', label: 'Products', sub: 'Manage products' }]
  return opts.hasOrders ? [orders] : []
}
