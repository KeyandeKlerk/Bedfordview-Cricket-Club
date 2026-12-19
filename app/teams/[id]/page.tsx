import type { Metadata } from 'next'
import Link from 'next/link'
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

type Props = { params: Promise<{ id: string }> }
const load = cache(async (id: string) => getPublicTeam(await createServerDb(), id))

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const team = await load((await params).id)
  return { title: team?.name ?? 'Team' }
}

function MatchRow({ m, href, timezone, time = false }: { m: MatchWithRefs; href: string; timezone: string; time?: boolean }) {
  const when = new Date(m.match_date).toLocaleString('en-ZA', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: timezone, ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
  return (
    <Link href={href} className="card" style={{ display: 'block', padding: '14px 16px', marginBottom: 8, textDecoration: 'none' }}>
      <div style={{ fontWeight: 700, color: 'var(--text)' }}>vs {m.opponent?.canonical_name ?? 'TBC'}</div>
      <div style={{ fontSize: 13, color: 'var(--muted)' }}>{[when, competitionLabel(m), m.ground?.name].filter(Boolean).join(' · ')}</div>
      {m.result_text && <div style={{ fontSize: 13, color: 'var(--sky)', marginTop: 4 }}>{m.result_text}</div>}
    </Link>
  )
}

function Leaders({ title, unit, rows }: { title: string; unit: string; rows: { id: string; name: string; n: number }[] }) {
  if (!rows.length) return null
  return (
    <section aria-label={title} className="card" style={{ padding: 18 }}>
      <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>{title}</h3>
      <ol style={{ margin: 0, paddingLeft: 20 }}>
        {rows.map((r) => <li key={r.id} style={{ padding: '4px 0' }}><Link href={`/players/${r.id}`} style={{ color: 'var(--text)' }}>{r.name}</Link> <strong>{r.n}</strong> {unit}</li>)}
      </ol>
    </section>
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
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <style>{`
        .tp-grid { display: grid; grid-template-columns: 1fr; gap: 28px; padding-top: 8px; }
        @media (min-width: 900px) { .tp-grid { grid-template-columns: 1fr 1fr; } }
        .tp-grid h2 { font-size: 18px; margin: 0 0 12px; }
        .tp-more { display: inline-flex; align-items: center; min-height: 44px; font-size: 14px; }
        .tp-record { display: flex; gap: 24px; margin: 0; flex-wrap: wrap; }
        .tp-record dt { font-size: 12px; color: var(--muted); }
        .tp-record dd { margin: 0; font-size: 24px; font-weight: 800; }
      `}</style>
      <div className="page-hero"><div className="container">
        <div className="section-label"><Link href="/club/teams" style={{ color: 'inherit' }}>Teams</Link></div>
        <h1 style={{ overflowWrap: 'anywhere' }}>{team.name}</h1>
        <p style={{ marginTop: 12, fontSize: 15 }}>{team.category === 'junior' ? 'Junior' : 'Senior'} team of {settings.name}.{!team.is_active && ' No longer playing.'}</p>
      </div></div>
      <div className="container" style={{ paddingTop: 24 }}><LiveNowStrip teamId={team.id} /></div>
      <div className="container tp-grid">
        <div>
          {(team.is_active || fixtures.length > 0) && (
            <section aria-label="Next fixtures" style={{ marginBottom: 28 }}>
              <h2>Next fixtures</h2>
              {fixtures.length === 0 && <p style={{ color: 'var(--muted)' }}>No fixtures scheduled.</p>}
              {fixtures.slice(0, 3).map((m) => <MatchRow key={m.id} m={m} href={`/matches/${m.id}`} timezone={settings.timezone} time />)}
              {fixtures.length > 3 && <Link className="tp-more" href={`/matches${q}&view=upcoming`}>All fixtures →</Link>}
              <SubscribeCalendar filter={{ team: team.id }} />
            </section>
          )}
          <section aria-label="Latest results">
            <h2>Latest results</h2>
            {latest.length === 0 && <p style={{ color: 'var(--muted)' }}>No results yet.</p>}
            {latest.slice(0, 5).map((m) => <MatchRow key={m.id} m={m} href={`/matches/${m.id}`} timezone={settings.timezone} />)}
            {latest.length > 5 && <Link className="tp-more" href={`/matches${q}&view=results&season=all`}>All results →</Link>}
          </section>
        </div>
        <div>
          {season && played.length > 0 && (<>
            <h2>{season.name}</h2>
            <dl className="tp-record" aria-label="Season record" style={{ marginBottom: 20 }}>
              {([['Played', record.played], ['Won', record.won], ['Lost', record.lost], ['Other', record.other]] as const)
                .filter(([k, n]) => k !== 'Other' || n > 0).map(([k, n]) => <div key={k}><dt>{k}</dt><dd>{n}</dd></div>)}
            </dl>
            <div style={{ display: 'grid', gap: 12 }}>
              <Leaders title="Most runs" unit="runs" rows={top(batting, (r) => r.total_runs)} />
              <Leaders title="Most wickets" unit="wickets" rows={top(bowling, (r) => r.wickets)} />
            </div>
          </>)}
          {scoringOn && (names
            ? <Link className="tp-more" href={`/stats${q}`}>All statistics →</Link>
            : <Link className="tp-more" href="/stats?category=junior">Junior statistics →</Link>)}
        </div>
      </div>
    </div>
  )
}
