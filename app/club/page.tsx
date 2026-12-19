import { getClubSettings } from '@/lib/db/club'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { createServerDb } from '@/lib/supabase/server'
import { getWords } from '@/lib/wording-server'
import PageHeader from '@/components/ui/PageHeader'
import { ListGroup, ListRow } from '@/components/ui/ListRow'
import Icon from '@/components/ui/Icon'

export const dynamic = 'force-dynamic'

/** Everything about the organisation in one place (redesign §5.7): membership, shop, teams, contact, privacy. */
export default async function ClubPage() {
  const w = await getWords()
  const [enabled, settings] = await Promise.all([getEnabledModules(), getClubSettings(await createServerDb()).catch(() => null)])
  const rows = [
    moduleOn(enabled, 'memberships') && { href: '/club/membership', icon: 'users' as const, title: 'Membership', detail: 'Join or renew, and see the fees' },
    moduleOn(enabled, 'shop') && { href: '/club/shop', icon: 'trophy' as const, title: 'Shop', detail: 'Playing kit and more' },
    moduleOn(enabled, 'matches') && { href: '/club/teams', icon: 'users' as const, title: 'Teams', detail: 'Who plays in which team, and their matches' },
    { href: '/club/contact', icon: 'map-pin' as const, title: 'Contact', detail: 'Send us a message, or find us' },
    { href: '/club/privacy', icon: 'info' as const, title: 'Privacy', detail: 'How we look after your information' },
  ].filter((r) => r !== false)
  return (
    <div className="page">
      <div className="container" style={{ paddingBottom: 80, maxWidth: 760 }}>
        <PageHeader title={settings?.name ?? w.Org} description={`About the ${w.org}.`} />
        <ListGroup label={`About the ${w.org}`}>
          {rows.map((r) => (
            <ListRow key={r.href} href={r.href} title={r.title} detail={r.detail} leading={<Icon name={r.icon} />} />
          ))}
        </ListGroup>
      </div>
    </div>
  )
}
