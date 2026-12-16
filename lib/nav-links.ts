import { moduleOn, SELLING, type EnabledModules, type ModuleKey } from '@/lib/modules'

type PublicLink = { href: string; label: string; module?: ModuleKey | readonly ModuleKey[] }

const PUBLIC_LINKS: PublicLink[] = [
  { href: '/fixtures', label: 'Fixtures', module: 'matches' },
  { href: '/results',  label: 'Results', module: 'matches' },
  { href: '/teams',    label: 'Teams', module: 'matches' },
  { href: '/squad',    label: 'Squad', module: 'matches' },
  { href: '/stats',    label: 'Stats', module: 'scoring' },
  { href: '/records',  label: 'Records', module: 'scoring' },
  { href: '/analytics', label: 'Analytics', module: 'analytics' },
  { href: '/news',     label: 'News', module: 'media' },
  { href: '/shop',     label: 'Shop', module: SELLING },
  { href: '/contact',  label: 'Contact' },
]

const FOOTER_LINKS: PublicLink[] = [
  { href: '/fixtures', label: 'Fixtures', module: 'matches' },
  { href: '/results',  label: 'Results', module: 'matches' },
  { href: '/stats',    label: 'Stats', module: 'scoring' },
  { href: '/gallery',  label: 'Gallery', module: 'media' },
  { href: '/contact',  label: 'Contact' },
  { href: '/privacy',  label: 'Privacy' },
]

/** The home page footer for a club with these modules. */
export function footerLinks(enabled: EnabledModules): { href: string; label: string }[] {
  return FOOTER_LINKS.filter(l => moduleOn(enabled, l.module)).map(({ href, label }) => ({ href, label }))
}

/** The public menu for a club with these modules. */
export function publicLinks(enabled: EnabledModules): { href: string; label: string }[] {
  return PUBLIC_LINKS.filter(l => moduleOn(enabled, l.module)).map(({ href, label }) => ({
    href,
    // The page sells memberships and kit; without kit it is the membership page.
    label: href === '/shop' && !moduleOn(enabled, 'shop') ? 'Membership' : label,
  }))
}
