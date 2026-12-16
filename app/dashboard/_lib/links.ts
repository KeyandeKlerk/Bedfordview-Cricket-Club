export function getAdminLinks(pro: boolean) {
  return [
    { href: '/admin/matches',      icon: '⚡', label: 'Matches',      sub: 'Manage, score & create' },
    { href: '/admin/availability', icon: '📅', label: 'Availability', sub: 'Windows & selection'    },
    { href: '/admin/news',         icon: '📰', label: 'News',         sub: 'Articles & match reports' },
    { href: '/admin/players',      icon: '👤', label: 'Players',      sub: 'Squad, accounts & roles' },
    { href: '/admin/seasons',      icon: '📆', label: 'Seasons',      sub: 'Manage seasons'          },
    { href: '/admin/opponents',    icon: '🏏', label: 'Opponents',    sub: 'Opposition clubs'        },
    { href: '/admin/grounds',      icon: '📍', label: 'Grounds',      sub: 'Match venues'            },
    { href: '/admin/competitions', icon: '🏆', label: 'Competitions', sub: 'Leagues & cups'          },
    { href: '/admin/safeguarding', icon: '🛡️', label: 'Safeguarding', sub: 'Coach & volunteer checks' },
    { href: '/admin/settings',     icon: '🎨', label: 'Branding',     sub: 'Logo, colours & name'    },
    ...(pro ? [{ href: '/analytics', icon: '📈', label: 'Analytics', sub: 'Season & match analytics' }] : []),
  ]
}

export const SCORER_LINKS = [
  { href: '/admin/matches',      icon: '⚡', label: 'Matches',      sub: 'View & score matches', },
  { href: '/admin/availability', icon: '📅', label: 'Availability', sub: 'Windows & selection',  },
]

export const SHOP_LINKS = [
  { href: '/admin/orders',   icon: '📦', label: 'Orders',   sub: 'Manage orders',   },
  { href: '/admin/products', icon: '🛒', label: 'Products', sub: 'Manage products', },
]
