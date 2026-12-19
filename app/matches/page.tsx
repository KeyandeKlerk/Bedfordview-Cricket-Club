import ModuleGate from '@/components/ModuleGate'
import { listFixtures, listResults, type MatchWithRefs } from '@/lib/db/cricket'
import { listPublicTeams, listSeasons, type PublicTeam } from '@/lib/db/club'
import { allPages } from '@/lib/db/paging'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { defaultView, parseView } from '@/lib/matches-list'
import { createServerDb } from '@/lib/supabase/server'
import MatchesList from './_components/MatchesList'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Matches' }

type Search = { view?: string; team?: string; season?: string; category?: string }

/** Fixtures, results and live matches in one list (redesign §5.2). Every filter is in the URL. */
export default async function MatchesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams
  const db = await createServerDb()
  const [enabled, seasons, teams, fixtures] = await Promise.all([
    getEnabledModules(),
    listSeasons(db).catch(() => []),
    // Without the list there is no team filter; the matches still show.
    listPublicTeams(db).catch((): PublicTeam[] => []),
    allPages((page) => listFixtures(db, { page })).catch((): MatchWithRefs[] => []),
  ])
  // Results are per season: the active one (else the latest) unless the link chose another, or all.
  const current = seasons.find((s) => s.is_active) ?? seasons[0]
  const seasonParam = typeof sp.season === 'string' ? sp.season : ''
  const seasonId = seasonParam === 'all' ? undefined : seasons.find((s) => s.id === seasonParam)?.id ?? current?.id
  const results = await allPages((page) => listResults(db, { page, seasonId })).catch((): MatchWithRefs[] => [])

  const juniors = moduleOn(enabled, 'juniors')
  const category = juniors && (sp.category === 'senior' || sp.category === 'junior') ? sp.category : ''
  const fallback = defaultView(fixtures, results.length, new Date())

  return (
    <ModuleGate module="matches">
      <MatchesList
        fixtures={fixtures} results={results} teams={teams}
        seasons={seasons.map((s) => ({ id: s.id, name: s.name }))} currentSeasonId={current?.id ?? ''}
        view={parseView(sp.view) ?? fallback} fallbackView={fallback}
        teamId={typeof sp.team === 'string' ? sp.team : ''} category={category} showCategory={juniors}
        liveOn={moduleOn(enabled, 'scoring')}
      />
    </ModuleGate>
  )
}
