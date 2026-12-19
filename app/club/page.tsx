import { getClubSettings } from '@/lib/db/club'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { createServerDb } from '@/lib/supabase/server'
import { getWords } from '@/lib/wording-server'
import PageHeader from '@/components/ui/PageHeader'
import { ListGroup, ListRow } from '@/components/ui/ListRow'
import Icon from '@/components/ui/Icon'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { listProducts, type Product } from '@/lib/db/commerce'
import { lowestPrice } from '@/lib/home'
import { formatMoney } from '@/lib/shop'

export const dynamic = 'force-dynamic'

/** Everything about the organisation in one place (redesign §5.7): membership, shop, teams, contact, privacy. */
export default async function ClubPage() {
  const w = await getWords()
  const db = await createServerDb()
  const enabled = await getEnabledModules()
  const membershipsOn = moduleOn(enabled, 'memberships')
  const [settings, memberships] = await Promise.all([
    getClubSettings(db).catch(() => null),
    membershipsOn ? listProducts(db).then((p) => p.filter((x) => x.category === 'membership')).catch((): Product[] => []) : Promise.resolve([] as Product[]),
  ])
  const fromPrice = lowestPrice(memberships)
  const price = fromPrice != null ? formatMoney(fromPrice, settings?.currency ?? 'ZAR') : null
  const rows = [
    membershipsOn && { href: '/club/membership', icon: 'users' as const, title: 'Membership', detail: price ? `From ${price} · join or renew` : 'Join or renew, and see the fees' },
    moduleOn(enabled, 'shop') && { href: '/club/shop', icon: 'trophy' as const, title: 'Shop', detail: 'Playing kit and more' },
    moduleOn(enabled, 'matches') && { href: '/club/teams', icon: 'users' as const, title: 'Teams', detail: 'Who plays in which team, and their matches' },
    { href: '/club/contact', icon: 'map-pin' as const, title: 'Contact', detail: 'Send us a message, or find us' },
    { href: '/club/privacy', icon: 'info' as const, title: 'Privacy', detail: 'How we look after your information' },
  ].filter((r) => r !== false)
  return (
    <div className="page">
      <style>{`.club-join { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding: 20px; margin-bottom: 24px; }`}</style>
      <div className="container" style={{ paddingBottom: 80, maxWidth: 760 }}>
        <PageHeader title={settings?.name ?? w.Org} description={`About the ${w.org}.`} />
        {membershipsOn && (
          <Card as="section" className="club-join">
            <div>
              <h2 style={{ margin: 0, font: '700 19px var(--font-display), sans-serif' }}>Join the {w.org}</h2>
              <p style={{ margin: '4px 0 0', color: 'var(--muted)' }}>
                {price ? `Memberships from ${price}.` : 'See the memberships on offer.'}
              </p>
            </div>
            <Button href="/club/membership" variant="primary">See memberships</Button>
          </Card>
        )}
        <ListGroup label={`About the ${w.org}`}>
          {rows.map((r) => (
            <ListRow key={r.href} href={r.href} title={r.title} detail={r.detail} leading={<Icon name={r.icon} />} />
          ))}
        </ListGroup>
      </div>
    </div>
  )
}
