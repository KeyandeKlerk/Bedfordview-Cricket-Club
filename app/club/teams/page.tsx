import type { Metadata } from 'next'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import Icon from '@/components/ui/Icon'
import { ListGroup, ListRow } from '@/components/ui/ListRow'
import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings, listPublicTeams } from '@/lib/db/club'
import { getWords } from '@/lib/wording-server'

export const metadata: Metadata = { title: 'Teams' }

export default async function TeamsPage() {
  const w = await getWords()
  const db = await createServerDb()
  const [teams, settings] = await Promise.all([listPublicTeams(db), getClubSettings(db).catch(() => null)])
  const active = teams.filter((t) => t.is_active)
  const groups = [['Senior', active.filter((t) => t.category !== 'junior')], ['Junior', active.filter((t) => t.category === 'junior')]] as const

  return (
    <div className="page">
      <div className="container" style={{ paddingBottom: 80, maxWidth: 760 }}>
        <PageHeader title="Teams" back={{ href: '/club', label: w.Org }} description={`The sides ${settings?.name ?? `the ${w.org}`} puts out.`} />
        {active.length === 0 && <EmptyState icon="users">No teams to show yet.</EmptyState>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {groups.filter(([, list]) => list.length > 0).map(([label, list]) => (
            <ListGroup key={label} heading={label} label={`${label} teams`}>
              {list.map((t) => <ListRow key={t.id} href={`/teams/${t.id}`} title={t.name} leading={<Icon name="users" />} />)}
            </ListGroup>
          ))}
        </div>
      </div>
    </div>
  )
}
