import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import LiveNowStrip from '@/components/LiveNowStrip'
import SubscribeCalendar from '@/components/share/SubscribeCalendar'
import { competitionLabel } from '@/lib/cricket/match-label'
import { getClubSettings, getPublicTeam, listSeasons } from '@/lib/db/club'
import { listFixtures, listResults, type MatchWithRefs } from '@/lib/db/cricket'
import { allPages } from '@/lib/db/paging'
import { getSession } from '@/lib/db/session'
import { juniorListsShown } from '@/lib/junior-protection'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { teamBatting, teamBowling } from '@/lib/db/stats'
import { createServerDb } from '@/lib/supabase/server'
import { teamRecord } from '@/lib/team-record'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import StatTile from '@/components/ui/StatTile'
import { ListGroup, ListRow } from '@/components/ui/ListRow'

type Props = { params: Promise<{ id: string }> }
const load = cache(async (id: string) => getPublicTeam(await createServerDb(), id))

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const team = await load((await params).id)
  return { title: team?.name ?? 'Team' }
}

function MatchRow({ m, timezone, time = false }: { m: MatchWithRefs; timezone: string; time?: boolean }) {
  const when = new Date(m.match_date).toLocaleString('en-ZA', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: timezone, ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
  return (
    <ListRow href={`/matches/${m.id}`} title={`vs ${m.opponent?.canonical_name ?? 'TBC'}`}
      detail={m.result_text ?? [when, competitionLabel(m), m.ground?.name].filter(Boolean).join(' · ')} />
  )
}

function Leaders({ title, unit, rows }: { title: string; unit: string; rows: { id: string; name: string; n: number }[] }) {
  if (!rows.length) return null
  return (
    <ListGroup heading={title}>
      {rows.map((r) => <ListRow key={r.id} href={`/players/${r.id}`} title={r.name} value={`${r.n} ${unit}`} />)}
    </ListGroup>
  )
}

/** One team: what is next, how the season is going, who is leading. Never its squad, and a junior
 * team's players only while the club does not protect children: a list under "U13" shows their ages. */
export default async function TeamPage({ params }: Props) {
  const { id } = await params
  const team = await load(id)
  if (!team) notFound()
  const db = await createServerDb()
  const [settings, seasons] = await Promise.all([getClubSettings(db), listSeasons(db)])
  const season = seasons.find((s) => s.is_active) ?? null
  const names = team.category !== 'junior' || juniorListsShown(settings.junior_display, (await getSession(db)).capabilities)
  const scoringOn = moduleOn(await getEnabledModules(), 'scoring')
  const inSeason = season ? { teamId: team.id, seasonId: season.id } : null
  const [fixtures, latest, played, batting, bowling] = await Promise.all([
    // A match not started on the day stays listed until the next morning.
    listFixtures(db, { teamId: team.id, from: new Date(Date.now() - 12 * 3_600_000).toISOString() }), // eslint-disable-line react-hooks/purity -- server component, rendered per request
    listResults(db, { teamId: team.id }),
    inSeason ? allPages((page) => listResults(db, { ...inSeason, page })) : [],
    inSeason && names && scoringOn ? teamBatting(db, inSeason).catch(() => []) : [],
    inSeason && names && scoringOn ? teamBowling(db, inSeason).catch(() => []) : [],
  ])
  const record = teamRecord(played)
  const top = <T extends { player_id: string | null; player_name: string | null }>(rows: T[], n: (r: T) => number | null) =>
    rows.filter((r) => r.player_id && r.player_name && (n(r) ?? 0) > 0).slice(0, 5).map((r) => ({ id: r.player_id!, name: r.player_name!, n: n(r)! }))
  const q = `?team=${team.id}`

  return (
    <div className="page">
      <style>{`
        .tp-grid { display: grid; grid-template-columns: 1fr; gap: 28px; }
        @media (min-width: 900px) { .tp-grid { grid-template-columns: 1fr 1fr; } }
        .tp-col { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
        .tp-h2 { font: 700 19px var(--font-display), sans-serif; margin: 0 0 12px; color: var(--text); }
        .tp-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(90px, 1fr)); gap: 12px; }
        .tp-empty { color: var(--muted); margin: 0; }
        .tp-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
      `}</style>
      <div className="container" style={{ paddingBottom: 80 }}>
        <PageHeader title={team.name} back={{ href: '/club/teams', label: 'Teams' }}
          description={`${team.category === 'junior' ? 'Junior' : 'Senior'} team of ${settings.name}.${!team.is_active ? ' No longer playing.' : ''}`} />
        <LiveNowStrip teamId={team.id} />
        <div className="tp-grid">
          <div className="tp-col">
            {(team.is_active || fixtures.length > 0) && (
              <div>
                <ListGroup heading="Next fixtures">
                  {fixtures.length === 0 && <li className="tp-empty" style={{ padding: 16 }}>No fixtures scheduled.</li>}
                  {fixtures.slice(0, 3).map((m) => <MatchRow key={m.id} m={m} timezone={settings.timezone} time />)}
                </ListGroup>
                <div className="tp-actions">
                  {fixtures.length > 3 && <Button href={`/matches${q}&view=upcoming`} variant="quiet">All fixtures</Button>}
                  <SubscribeCalendar filter={{ team: team.id }} />
                </div>
              </div>
            )}
            <div>
              <ListGroup heading="Latest results">
                {latest.length === 0 && <li className="tp-empty" style={{ padding: 16 }}>No results yet.</li>}
                {latest.slice(0, 5).map((m) => <MatchRow key={m.id} m={m} timezone={settings.timezone} />)}
              </ListGroup>
              {latest.length > 5 && <div className="tp-actions"><Button href={`/matches${q}&view=results&season=all`} variant="quiet">All results</Button></div>}
            </div>
          </div>
          <div className="tp-col">
            {season && played.length > 0 && (<>
              <section aria-label="Season record">
                <h2 className="tp-h2">This season · {season.name}</h2>
                <div className="tp-tiles">
                  {([['Played', record.played], ['Won', record.won], ['Lost', record.lost], ['Other', record.other]] as const)
                    .filter(([k, n]) => k !== 'Other' || n > 0).map(([k, n]) => <StatTile key={k} value={n} label={k} />)}
                </div>
              </section>
              <Leaders title="Most runs" unit="runs" rows={top(batting, (r) => r.total_runs)} />
              <Leaders title="Most wickets" unit="wickets" rows={top(bowling, (r) => r.wickets)} />
            </>)}
            {scoringOn && (names
              ? <div><Button href={`/stats${q}`}>All statistics</Button></div>
              : <div><Button href="/stats?category=junior">Junior statistics</Button></div>)}
          </div>
        </div>
      </div>
    </div>
  )
}
