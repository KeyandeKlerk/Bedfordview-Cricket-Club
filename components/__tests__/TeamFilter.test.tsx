import { render, screen, waitFor } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

const first = { id: 'first', name: 'First XI', category: 'senior', is_active: true }
const second = { id: 'second', name: 'Second XI', category: 'senior', is_active: true }
const kids = { id: 'kids', name: 'U13 A', category: 'junior', is_active: true }
const m = vi.hoisted(() => ({ teams: vi.fn(), stats: { team: vi.fn(), season: vi.fn(), career: vi.fn() } }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useClub: () => ({ name: 'Club', shortName: 'CC', timezone: 'Africa/Johannesburg' }) }))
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

import StatsContent from '../StatsContent'

const bat = (player_name: string, total_runs: number) => ({ player_id: player_name, player_name, team_category: 'senior', total_runs })

beforeEach(() => {
  vi.clearAllMocks()
  m.teams.mockResolvedValue([first, second, kids])
  m.stats.team.mockResolvedValue([bat('Team Player', 10)])
  m.stats.season.mockResolvedValue([bat('Season Player', 50)])
  m.stats.career.mockResolvedValue([])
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
