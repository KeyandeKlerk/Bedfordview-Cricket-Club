import { moduleOn, SELLING } from '@/lib/modules'
import { canRenew } from '@/lib/membership'
import { getWords } from '@/lib/wording-server'
import { loadDashboard } from './_lib/loadDashboard'
import GuardianInvites from '@/components/dashboard/GuardianInvites'
import CreateProfileCard from '@/components/dashboard/CreateProfileCard'
import PageHeader from '@/components/ui/PageHeader'
import Card from '@/components/ui/Card'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import Icon from '@/components/ui/Icon'
import { ListGroup, ListRow } from '@/components/ui/ListRow'
import { SELECTION_LABEL } from '@/lib/my-club'
import TodoList, { type TodoLink, type TodoWindowGroup } from './_components/TodoList'
import s from './_components/my-club.module.css'

export const dynamic = 'force-dynamic'

const day = (iso: string, timeZone?: string, time = true) =>
  new Date(iso).toLocaleString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}), timeZone })

/** My club (redesign §4.3): what to do first, then how the season stands, then everything else. */
export default async function DashboardPage() {
  const d = await loadDashboard()
  const w = await getWords()
  const tz = d.settings.timezone ?? undefined
  const { enabled, session } = d
  const membershipsOn = moduleOn(enabled, 'memberships')

  // Availability grouped by request, so each request keeps a link to its full page.
  const groups: TodoWindowGroup[] = []
  for (const t of d.availability) {
    let g = groups.find((x) => x.windowId === t.windowId)
    if (!g) groups.push(g = { windowId: t.windowId, title: t.windowTitle, deadlineLabel: day(t.deadline, tz), items: [] })
    g.items.push(t)
  }

  const links: TodoLink[] = [
    ...d.unpaid.map((o) => ({ key: `order:${o.id}`, href: `/club/shop/order/${o.id}`, title: `Payment due: order ${o.reference}`, detail: 'Pay by EFT, then upload your proof of payment' })),
    ...(d.isCoachRole && !d.allSetupDone && d.setupSteps.length ? [{ key: 'setup', href: '/admin/setup', title: `Finish setting up the ${w.org}`, detail: `${d.setupDone} of ${d.setupSteps.length} steps done` }] : []),
    ...(d.pendingOrderCount > 0 ? [{ key: 'orders', href: '/admin/orders', title: `${d.pendingOrderCount} order${d.pendingOrderCount === 1 ? '' : 's'} awaiting payment`, detail: 'Check payments and mark them paid' }] : []),
  ]

  const m = d.membership
  const renew = membershipsOn && m?.is_member && canRenew({ status: 'active', valid_until: m.valid_until })
  const forMe = session.playerId ? `?for=${session.playerId}` : ''

  return (
    <div className="page">
      <div className="container" style={{ paddingBottom: 80, maxWidth: 760 }}>
        <PageHeader title={`My ${w.org}`} description={d.firstName ? `Hello, ${d.firstName}.` : undefined} />

        {moduleOn(enabled, 'juniors') && <GuardianInvites />}

        {d.liveMatch && (moduleOn(enabled, 'matches') || d.isScorerRole) && (
          <Card as="section" className={s.live}>
            <span className={s.liveTitle}><Badge tone="live">Live</Badge> {d.settings.short_name} vs {d.liveMatch.opponent?.canonical_name ?? 'TBC'}</span>
            <span className={s.liveActions}>
              {moduleOn(enabled, 'matches') && <Button href={`/matches/${d.liveMatch.id}`}>Follow live</Button>}
              {d.isScorerRole && <Button href={`/admin/matches/${d.liveMatch.id}/score`} variant="primary">Open scorer</Button>}
            </span>
          </Card>
        )}

        <section className={s.section} aria-label="To do">
          <h2 className={s.h2}>To do</h2>
          <TodoList windows={groups} selections={d.toConfirm} links={links} />
        </section>

        {d.cardState !== 'none' && <div className={s.section}><CreateProfileCard state={d.cardState} /></div>}

        <section className={s.section} aria-label="Your season">
          <h2 className={s.h2}>Your season{d.season ? ` · ${d.season.name}` : ''}</h2>
          <ListGroup label="Your season details">
            {d.next && (
              <ListRow href={`/matches/${d.next.id}`} leading={<Icon name="calendar" />} title={`Next: ${d.next.team?.name ?? d.settings.short_name} vs ${d.next.opponent?.canonical_name ?? 'TBC'}`}
                detail={day(d.next.match_date, tz)}
                badge={d.nextSelection ? <Badge tone={d.nextSelection === 'selected' ? 'good' : 'neutral'}>{SELECTION_LABEL[d.nextSelection]}</Badge> : undefined} />
            )}
            {session.playerId && (membershipsOn || m?.is_member) && (
              m?.is_member ? (
                <ListRow leading={<Icon name="check" />} title="Membership active"
                  detail={`${m.tier ? `${m.tier.charAt(0).toUpperCase()}${m.tier.slice(1)} · ` : ''}${m.valid_until ? `until ${day(m.valid_until, tz, false)}` : 'this season'}`}
                  value={renew ? <Button href={`/club/membership${forMe}`} variant="quiet" data-testid="dashboard-renew">Renew</Button> : undefined} />
              ) : (
                <ListRow href={`/club/membership${forMe}`} leading={<Icon name="users" />} title="Join this season" detail="No active membership this season" />
              )
            )}
            {session.playerId && moduleOn(enabled, 'scoring') && (
              <ListRow href={`/players/${session.playerId}`} leading={<Icon name="trophy" />} title="My stats" detail="Runs, wickets and recent matches" />
            )}
            {!d.next && !(session.playerId && (membershipsOn || m?.is_member)) && !(session.playerId && moduleOn(enabled, 'scoring')) && (
              <ListRow title="Nothing to show yet" detail={`Your matches and membership will appear here.`} />
            )}
          </ListGroup>
        </section>

        <section className={s.section} aria-label="Everything else">
          <h2 className={s.h2}>Everything else</h2>
          <ListGroup label="Everything else links">
            <ListRow href="/dashboard/family" leading={<Icon name="users" />} title="Family" detail={d.hasDependants ? 'Your children and their details' : 'Add a child you look after'} />
            <ListRow href="/notifications" leading={<Icon name="bell" />} title="Notifications" detail={d.unread ? `${d.unread} unread` : 'All read'}
              badge={d.unread ? <Badge tone="info">{d.unread}</Badge> : undefined} />
            {moduleOn(enabled, SELLING) && <ListRow href={membershipsOn ? `/club/membership${forMe}` : '/club/shop'} leading={<Icon name="trophy" />} title="Membership and payments" detail="Fees, orders and receipts" />}
            <ListRow href="/dashboard/privacy" leading={<Icon name="info" />} title="Account and privacy" detail="Your details, consents and data" />
            {d.isCoachRole && moduleOn(enabled, 'juniors') && (
              <ListRow href="/dashboard/safeguarding" leading={<Icon name="check" />} title="Safeguarding" detail="Your checks" />
            )}
            {d.hasStaffRole && <ListRow href="/admin" leading={<Icon name="settings" />} title={`${w.Org} admin`} detail="Matches, people, shop and settings" />}
          </ListGroup>
        </section>
      </div>
    </div>
  )
}
