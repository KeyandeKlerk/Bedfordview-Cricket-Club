import { moduleOn, type EnabledModules, type ModuleKey } from '@/lib/modules'

const PUBLIC_LINKS: { href: string; label: string; module?: ModuleKey }[] = [
  { href: '/fixtures', label: 'Fixtures' },
  { href: '/results',  label: 'Results' },
  { href: '/squad',    label: 'Squad' },
  { href: '/stats',    label: 'Stats' },
  { href: '/records',  label: 'Records' },
  { href: '/news',     label: 'News' },
  { href: '/shop',     label: 'Shop', module: 'shop' },
  { href: '/contact',  label: 'Contact' },
]

/** The public menu for a club with these modules. */
export function publicLinks(enabled: EnabledModules): { href: string; label: string }[] {
  return PUBLIC_LINKS.filter(l => moduleOn(enabled, l.module)).map(({ href, label }) => ({ href, label }))
}
