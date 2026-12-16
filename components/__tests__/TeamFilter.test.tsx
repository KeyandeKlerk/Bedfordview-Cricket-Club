import { render, screen, waitFor, within } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

const first = { id: 'first', name: 'First XI', category: 'senior', is_active: true }
const second = { id: 'second', name: 'Second XI', category: 'senior', is_active: true }
const kids = { id: 'kids', name: 'U13 A', category: 'junior', is_active: true }
const m = vi.hoisted(() => ({ matches: [] as object[], teams: vi.fn(), sub: vi.fn(), stats: { team: vi.fn(), season: vi.fn(), career: vi.fn() } }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useClub: () => ({ name: 'Club', shortName: 'CC', timezone: 'Africa/Johannesburg' }) }))
vi.mock('@/components/LiveNowStrip', () => ({ default: () => null }))
vi.mock('@/components/share/FixtureActions', () => ({ default: () => null }))
vi.mock('@/components/share/SubscribeCalendar', () => ({ default: ({ filter }: { filter?: object }) => { m.sub(filter); return null } }))
vi.mock('@/lib/db/cricket', () => ({ listFixtures: async () => m.matches, listResults: async () => m.matches }))
vi.mock('@/lib/db/club', () => ({
  listPublicTeams: m.teams,
  listSeasons: async () => [{ id: 's1', name: '2026/27', is_active: true }],
  listCompetitions: async () => [{ id: 'c1', name: 'League', season_id: 's1', category: 'senior' }, { id: 'c2', name: 'U13 League', season_id: 's1', category: 'junior' }],
}))
vi.mock('@/lib/db/stats', () => ({
  teamBatting: m.stats.team, teamBowling: async () => [], teamFielding: async () => [],
  seasonBatting: m.stats.season, seasonBowling: async () => [], seasonFielding: async () => [],
  careerBatting: m.stats.career, careerBowling: async () => [], careerFielding: async () => [],
  competitionBatting: async () => [], competitionBowling: async () => [], competitionFielding: async () => [],
}))

import FixturesContent from '../FixturesContent'
import ResultsContent from '../ResultsContent'
import StatsContent from '../StatsContent'

const match = (id: string, team: typeof first, opponent: string) =>
  ({ id, team, match_date: '2030-01-05T08:00:00Z', opponent: { canonical_name: opponent }, ground: null, competition: null, match_format: 't20', status: 'upcoming' })
const bat = (player_name: string, total_runs: number) => ({ player_id: player_name, player_name, team_category: 'senior', total_runs })

beforeEach(() => {
  vi.clearAllMocks()
  m.matches = [match('1', first, 'Riverside'), match('2', second, 'Hillcrest'), match('3', kids, 'Lakeside')]
  m.teams.mockResolvedValue([first, second, kids])
  m.stats.team.mockResolvedValue([bat('Team Player', 10)])
  m.stats.season.mockResolvedValue([bat('Season Player', 50)])
  m.stats.career.mockResolvedValue([])
})

for (const [name, Content] of [['fixtures', FixturesContent], ['results', ResultsContent]] as const) {
  it(`${name}: narrows to one team, and back`, async () => {
    render(<Content />)
    await userEvent.selectOptions(await screen.findByLabelText('Team'), 'second')
    expect(screen.getByText(/Hillcrest/)).toBeInTheDocument()
    expect(screen.queryByText(/Riverside/)).toBeNull()
    await userEvent.selectOptions(screen.getByLabelText('Team'), '')
    expect(screen.getByText(/Riverside/)).toBeInTheDocument()
  })

  it(`${name}: opens on the team in the link`, async () => {
    render(<Content initialTeam="first" />)
    expect(await screen.findByText(/Riverside/)).toBeInTheDocument()
    expect(screen.getByLabelText('Team')).toHaveValue('first')
    expect(screen.queryByText(/Hillcrest/)).toBeNull()
  })

  it(`${name}: the teams offered follow senior or junior, and a team of the other kind is let go`, async () => {
    render(<Content initialTeam="first" initialCategory="senior" />)
    await screen.findByText(/Riverside/)
    expect(within(screen.getByLabelText('Team')).queryByRole('option', { name: 'U13 A' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Junior' }))
    expect(screen.getByText(/Lakeside/)).toBeInTheDocument()
  })

  it(`${name}: an unknown team in the link shows everything; a club with one team has no filter`, async () => {
    const { unmount } = render(<Content initialTeam="merged-away" />)
    expect(await screen.findByText(/Riverside/)).toBeInTheDocument()
    expect(screen.getByText(/Hillcrest/)).toBeInTheDocument()
    unmount()
    m.matches = [match('1', first, 'Riverside')]
    m.teams.mockResolvedValue([first])
    render(<Content />)
    expect(await screen.findByText(/Riverside/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Team')).toBeNull()
  })
}

it('fixtures: the calendar link follows the team', async () => {
  render(<FixturesContent initialTeam="first" />)
  await screen.findByText(/Riverside/)
  await waitFor(() => expect(m.sub).toHaveBeenLastCalledWith({ team: 'first' }))
})

it('stats: a team from the link shows its numbers for the season, without the leagues; all teams goes back', async () => {
  render(<StatsContent initialTeam="first" />)
  expect(await screen.findByText('Team Player')).toBeInTheDocument()
  expect(m.stats.team).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ teamId: 'first', seasonId: 's1' }))
  expect(screen.queryByRole('button', { name: 'League' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'All Time' }))
  await waitFor(() => expect(m.stats.team).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ teamId: 'first', seasonId: null })))
  await userEvent.click(screen.getByRole('button', { name: /2026\/27/ }))
  await userEvent.selectOptions(screen.getByLabelText('Team'), '')
  expect(await screen.findByText('Season Player')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'League' })).toBeInTheDocument()
})

it('stats, children protected: junior teams are not offered, so no list of one junior team\'s children; a link to one opens junior cricket', async () => {
  m.stats.season.mockResolvedValue([{ ...bat('Kid S.', 5), team_category: 'junior' }])
  render(<StatsContent initialTeam="kids" juniorLists={false} />)
  expect(await screen.findByText('Kid S.')).toBeInTheDocument()
  expect(screen.queryByLabelText('Team')).toBeNull()
  expect(m.stats.team).not.toHaveBeenCalled()
})

it('stats, children protected: no league filter for juniors, whose leagues are age groups', async () => {
  m.stats.season.mockResolvedValue([bat('Senior Player', 9), { ...bat('Kid S.', 5), team_category: 'junior' }])
  render(<StatsContent juniorLists={false} />)
  expect(await screen.findByRole('button', { name: 'League' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Junior' }))
  expect(await screen.findByText('Kid S.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'U13 League' })).toBeNull()
})

it('stats, protection off: junior teams and leagues filter like senior ones', async () => {
  m.stats.team.mockResolvedValue([{ ...bat('Kid Star', 5), team_category: 'junior' }])
  render(<StatsContent initialTeam="kids" />)
  expect(await screen.findByText('Kid Star')).toBeInTheDocument()
  expect(screen.getByLabelText('Team')).toHaveValue('kids')
  await userEvent.selectOptions(screen.getByLabelText('Team'), '')
  expect(await screen.findByRole('button', { name: 'U13 League' })).toBeInTheDocument()
})

it('fixtures: a retired team from the link has none, rather than everyone\'s', async () => {
  m.teams.mockResolvedValue([first, second, { ...kids, id: 'old', name: 'Old XI', is_active: false }])
  render(<FixturesContent initialTeam="old" />)
  expect(await screen.findByText('No fixtures scheduled')).toBeInTheDocument()
  expect(screen.getByLabelText('Team')).toHaveValue('old')
})
