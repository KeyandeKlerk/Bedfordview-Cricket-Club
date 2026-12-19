import StatsContent from '@/components/StatsContent'
import { getClubSettings } from '@/lib/db/club'
import { getSession } from '@/lib/db/session'
import { getAnalyticsStatus } from '@/lib/db/stats'
import { juniorListsShown } from '@/lib/junior-protection'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { createServerDb } from '@/lib/supabase/server'
import AnalyticsContent from './_views/AnalyticsContent'
import RecordsContent from './_views/RecordsContent'
import StatsViewSwitch from './_views/StatsViewSwitch'

type Search = { view?: string; category?: string; team?: string }

/** Stats (redesign §5.5): Leaders, Records (was /records) and Analysis (was /analytics, with the analytics module). */
export default async function StatsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { view, category, team } = await searchParams
  const db = await createServerDb()
  const enabled = await getEnabledModules()
  const analysis = moduleOn(enabled, 'analytics')
  const viewSwitch = <StatsViewSwitch analysis={analysis} />

  if (view === 'records') return <RecordsContent category={category} viewSwitch={viewSwitch} showCategory={moduleOn(enabled, 'juniors') || category === 'junior'} />
  if (view === 'analysis' && analysis) {
    if ((await getAnalyticsStatus(db)) === 'on') return <AnalyticsContent viewSwitch={viewSwitch} />
    return (
      <div className="page"><div className="container" style={{ paddingTop: 32 }}>
        {viewSwitch}
        <p style={{ textAlign: 'center', padding: '80px 0', color: 'var(--muted)' }}>No analytics to show yet.</p>
      </div></div>
    )
  }
  const [settings, session] = await Promise.all([getClubSettings(db).catch(() => null), getSession(db).catch(() => null)])
  return (
    <StatsContent key={`${category}:${team}`} initialCategory={category === 'junior' ? 'junior' : 'senior'} initialTeam={typeof team === 'string' ? team : undefined}
      juniorLists={juniorListsShown(settings?.junior_display, session?.capabilities ?? [])} viewSwitch={viewSwitch}
      showCategory={moduleOn(enabled, 'juniors') || category === 'junior'} />
  )
}
