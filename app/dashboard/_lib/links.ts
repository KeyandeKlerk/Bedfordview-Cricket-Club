import { moduleOn, SELLING, type EnabledModules, type ModuleKey } from '@/lib/modules'

export type DashboardLink = { href: string; icon: string; label: string; sub: string; module?: ModuleKey }

export function getAdminLinks(enabled: EnabledModules): DashboardLink[] {
  const links: DashboardLink[] = [
    { href: '/admin/matches',      icon: '⚡', label: 'Matches',      sub: 'Manage, score & create' },
    { href: '/admin/availability', icon: '📅', label: 'Availability', sub: 'Windows & selection', module: 'team_management' },
    { href: '/admin/news',         icon: '📰', label: 'News',         sub: 'Articles & match reports', module: 'media' },
    { href: '/admin/players',      icon: '👤', label: 'Players',      sub: 'Squad, accounts & roles' },
    { href: '/admin/seasons',      icon: '📆', label: 'Seasons',      sub: 'Manage seasons'          },
    { href: '/admin/opponents',    icon: '🏏', label: 'Opponents',    sub: 'Opposition clubs'        },
    { href: '/admin/grounds',      icon: '📍', label: 'Grounds',      sub: 'Match venues'            },
    { href: '/admin/teams',        icon: '👥', label: 'Teams',        sub: 'The sides you put out'   },
    { href: '/admin/competitions', icon: '🏆', label: 'Competitions', sub: 'Leagues & cups'          },
    { href: '/admin/safeguarding', icon: '🛡️', label: 'Safeguarding', sub: 'Coach & volunteer checks', module: 'juniors' },
    { href: '/admin/settings',     icon: '🎨', label: 'Branding',     sub: 'Logo, colours & name'    },
    { href: '/analytics', icon: '📈', label: 'Analytics', sub: 'Season & match analytics', module: 'analytics' },
  ]
  return links.filter(l => moduleOn(enabled, l.module))
}

export function getScorerLinks(enabled: EnabledModules): DashboardLink[] {
  const links: DashboardLink[] = [
    { href: '/admin/matches',      icon: '⚡', label: 'Matches',      sub: 'View & score matches' },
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
