'use client'
import { useMemo } from 'react'
import { useClub } from '@/components/layout/SessionProvider'
import PageHeader from '@/components/ui/PageHeader'
import FilterBar, { type FilterSelect } from '@/components/ui/FilterBar'
import { ListGroup, ListRow } from '@/components/ui/ListRow'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import SubscribeCalendar from '@/components/share/SubscribeCalendar'
import { teamOptions } from '@/components/TeamFilter'
import type { PublicTeam } from '@/lib/db/club'
import type { MatchWithRefs } from '@/lib/db/cricket'
import { matchLabel } from '@/lib/cricket/match-label'
import { calendarPath } from '@/lib/calendar/events'
import { dayText, fixtureTitle, groupByMonth, matchOutcome, whenText, type MatchesView } from '@/lib/matches-list'
import LiveMatches from './LiveMatches'

function oversText(m: MatchWithRefs): string {
  return m.match_format === 't20' ? 'T20' : `${m.overs_per_innings} overs`
}

export default function MatchesList({ fixtures, results, teams, seasons, currentSeasonId, view, fallbackView, teamId, category, showCategory, liveOn }: {
  fixtures: MatchWithRefs[]
  results: MatchWithRefs[]
  teams: PublicTeam[]
  seasons: { id: string; name: string }[]
  currentSeasonId: string
  view: MatchesView
  fallbackView: MatchesView
  teamId: string
  category: '' | 'senior' | 'junior'
  showCategory: boolean
  liveOn: boolean
}) {
  const club = useClub()
  const tz = club.timezone

  const withMatches = useMemo(() => new Set([...fixtures, ...results].map((m) => m.team.id)), [fixtures, results])
  const options = teamOptions(teams, category || 'all', withMatches, teamId)
  // A team that is gone (merged, or an old link), or of the other category, narrows nothing.
  const chosen = options.find((t) => t.id === teamId)?.id ?? ''
  const keep = (m: MatchWithRefs) => (!category || m.team.category === category) && (!chosen || m.team.id === chosen)
  const upcoming = fixtures.filter(keep)
  const played = results.filter(keep)
  const shown = view === 'upcoming' ? upcoming : played

  const selects: FilterSelect[] = []
  if (options.length > 1 || chosen) {
    selects.push({ param: 'team', label: 'Team', options: [{ value: '', label: 'All teams' }, ...options.map((t) => ({ value: t.id, label: t.name }))] })
  }
  if (view === 'results' && seasons.length > 1) {
    const current = seasons.find((s) => s.id === currentSeasonId)
    selects.push({
      param: 'season', label: 'Season',
      options: [
        { value: '', label: current?.name ?? 'This season' },
        ...seasons.filter((s) => s.id !== currentSeasonId).map((s) => ({ value: s.id, label: s.name })),
        { value: 'all', label: 'All seasons' },
      ],
    })
  }
  if (showCategory) {
    selects.push({ param: 'category', label: 'Age', options: [{ value: '', label: 'Senior and junior' }, { value: 'senior', label: 'Senior' }, { value: 'junior', label: 'Junior' }] })
  }

  return (
    <div className="page">
      <div className="container" style={{ paddingBottom: 80 }}>
        <PageHeader title="Matches"
          action={view === 'upcoming' && upcoming.length > 0 ? <Button variant="quiet" href="#calendar">Add fixtures to my calendar</Button> : undefined} />
        <FilterBar
          view={{ label: 'Show', fallback: fallbackView, options: [
            { value: 'upcoming', label: 'Upcoming', count: upcoming.length },
            { value: 'results', label: 'Results', count: played.length },
          ] }}
          selects={selects}
        />

        {liveOn && <LiveMatches teamId={chosen} category={category} />}

        {shown.length === 0 ? (
          <EmptyState icon="calendar">
            {view === 'upcoming' ? 'No fixtures coming up.' : 'No results for these filters yet.'}
          </EmptyState>
        ) : (
          groupByMonth(shown, tz).map((g) => (
            <div key={g.month} style={{ marginBottom: 24 }}>
              <ListGroup heading={g.month}>
                {g.matches.map((m) => {
                  const title = fixtureTitle(m, club.shortName)
                  if (view === 'upcoming') {
                    return (
                      <ListRow key={m.id} href={`/matches/${m.id}`} title={title}
                        detail={[whenText(m.match_date, tz), m.ground?.name, `${matchLabel(m)} · ${oversText(m)}`].filter(Boolean).join(' · ')}
                        actions={[{ label: 'Add to calendar', href: calendarPath({ matchId: m.id }), download: true }]}
                        actionsLabel={`Actions for ${title}`} />
                    )
                  }
                  const outcome = matchOutcome(m)
                  return (
                    <ListRow key={m.id} href={`/matches/${m.id}`} title={title}
                      detail={[dayText(m.match_date, tz), matchLabel(m), m.result_text].filter(Boolean).join(' · ')}
                      badge={outcome ? <Badge tone={outcome.tone}>{outcome.word}</Badge> : undefined} />
                  )
                })}
              </ListGroup>
            </div>
          ))
        )}

        {view === 'upcoming' && upcoming.length > 0 && (
          <div id="calendar" style={{ marginTop: 32 }}>
            <SubscribeCalendar filter={chosen ? { team: chosen } : category ? { category } : undefined} />
          </div>
        )}
      </div>
    </div>
  )
}
