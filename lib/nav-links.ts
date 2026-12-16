import { moduleOn, SELLING, type EnabledModules, type ModuleKey } from '@/lib/modules'

const PUBLIC_LINKS: { href: string; label: string; module?: ModuleKey | readonly ModuleKey[] }[] = [
  { href: '/fixtures', label: 'Fixtures' },
  { href: '/results',  label: 'Results' },
  { href: '/squad',    label: 'Squad' },
  { href: '/stats',    label: 'Stats' },
  { href: '/records',  label: 'Records' },
  { href: '/news',     label: 'News', module: 'media' },
  { href: '/shop',     label: 'Shop', module: SELLING },
  { href: '/contact',  label: 'Contact' },
]

/** The public menu for a club with these modules. */
export function publicLinks(enabled: EnabledModules): { href: string; label: string }[] {
  return PUBLIC_LINKS.filter(l => moduleOn(enabled, l.module)).map(({ href, label }) => ({
    href,
    // The page sells memberships and kit; without kit it is the membership page.
    label: href === '/shop' && !moduleOn(enabled, 'shop') ? 'Membership' : label,
  }))
}
