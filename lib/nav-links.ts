import { moduleOn, type EnabledModules, type ModuleKey } from '@/lib/modules'
import { wordsFor, type Words } from '@/lib/wording'

type PublicLink = { href: string; label: string; module?: ModuleKey | readonly ModuleKey[] }

// Redesign §4.1: five items, each still following its module. Club is always there (membership, shop, teams,
// contact and privacy live under it).
const PUBLIC_LINKS: PublicLink[] = [
  { href: '/matches', label: 'Matches', module: 'matches' },
  { href: '/players', label: 'Players', module: 'matches' },
  { href: '/stats',   label: 'Stats', module: 'scoring' },
  { href: '/news',    label: 'News', module: 'media' },
  { href: '/club',    label: 'Club' },
]

const FOOTER_LINKS: PublicLink[] = [...PUBLIC_LINKS, { href: '/club/privacy', label: 'Privacy' }]

// "Club" follows the wording (a school's menu says School).
const visible = (links: PublicLink[], enabled: EnabledModules, w: Words) =>
  links.filter(l => moduleOn(enabled, l.module)).map(({ href, label }) => ({ href, label: href === '/club' ? w.Org : label }))

/** The public menu for a client with these modules. */
export function publicLinks(enabled: EnabledModules, w: Words = wordsFor('club')): { href: string; label: string }[] {
  return visible(PUBLIC_LINKS, enabled, w)
}

/** The footer: the menu plus Privacy. */
export function footerLinks(enabled: EnabledModules, w: Words = wordsFor('club')): { href: string; label: string }[] {
  return visible(FOOTER_LINKS, enabled, w)
}
