import { render, screen, waitFor, within } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

const comp = (o: object) => ({ is_active: true, category: 'senior', match_format: 'odi', overs_per_innings: 40, xi_size: 11, last_man_stands: false, max_overs_per_bowler: 8, free_hit_on_no_ball: true, ...o })
const m = vi.hoisted(() => ({ push: vi.fn(), createFixture: vi.fn(), teams: [] as object[], caps: ['admin'], coached: null as string[] | null }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: m.push }) }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useClubStatus: () => ({ readOnly: false }), useModules: () => null, useSession: () => ({ userId: 'u', capabilities: m.caps, coachedTeamIds: m.coached }) }))
vi.mock('@/lib/db/cricket', () => ({ createFixture: m.createFixture }))
vi.mock('@/lib/db/club', async (orig) => ({
  ...(await orig<typeof import('@/lib/db/club')>()),
  listSeasons: async () => [{ id: 's1', name: '2026/27', is_active: true }],
  listOpponents: async () => [{ id: 'o1', canonical_name: 'Rovers' }],
  listGrounds: async () => [],
  listTeams: async () => m.teams,
  getClubSettings: async () => ({ default_scoring_mode: 'club', default_xi_size: 9 }),
  getEntitlements: async () => null,
  listCompetitions: async () => [comp({ id: 'cup', name: 'Cup', free_hit_on_no_ball: false }), comp({ id: 'league', name: 'League' }), comp({ id: 'kids', name: 'Kids', category: 'junior' })],
}))

import Page from '../page'

beforeEach(() => {
  vi.clearAllMocks()
  m.caps = ['admin']
  m.coached = null
  m.teams = [
    { id: 't1', name: '1st XI', category: 'senior', is_active: true, entries: [{ competition: { id: 'league', name: 'League', season_id: 's1' } }], matchCount: 3 },
    { id: 't2', name: 'U13', category: 'junior', is_active: true, entries: [], matchCount: 0 },
    { id: 't3', name: 'Old side', category: 'senior', is_active: false, entries: [], matchCount: 9 },
  ]
})

async function fill(team: string, competition: string) {
  render(<Page />)
  await screen.findByRole('option', { name: /League/ })
  await userEvent.selectOptions(screen.getByLabelText('Team *'), team)
  await userEvent.selectOptions(screen.getByLabelText('Competition *'), competition)
  await userEvent.selectOptions(screen.getByLabelText('Opponent *'), 'o1')
  await userEvent.type(screen.getByLabelText('Match Date & Time *'), '2026-12-20T09:00')
}
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Create Match' }))

it('a friendly: no competition, its own overs and players, the club default side size', async () => {
  await fill('t2', 'friendly')
  expect(screen.getByLabelText('Players per side')).toHaveValue(9)
  await userEvent.clear(screen.getByLabelText('Overs per innings'))
  await userEvent.type(screen.getByLabelText('Overs per innings'), '15')
  await submit()
  await waitFor(() => expect(m.push).toHaveBeenCalled())
  expect(m.createFixture.mock.calls[0][1]).toMatchObject({ team_id: 't2', competition_id: null, overs_per_innings: 15, xi_size: 9, match_format: 'club', max_overs_per_bowler: null })
})

it('a league match takes its playing conditions from the competition', async () => {
  await fill('t1', 'league')
  expect(screen.queryByLabelText('Overs per innings')).toBeNull()
  await submit()
  await waitFor(() => expect(m.push).toHaveBeenCalled())
  expect(m.createFixture.mock.calls[0][1]).toMatchObject({ team_id: 't1', competition_id: 'league', overs_per_innings: 40, xi_size: 11, match_format: 'odi', max_overs_per_bowler: 8 })
})

it('competitions match the team, its own first; retired teams are not offered', async () => {
  render(<Page />)
  await screen.findByRole('option', { name: /League/ })
  expect(within(screen.getByLabelText('Team *')).queryByRole('option', { name: /Old side/ })).toBeNull()
  await userEvent.selectOptions(screen.getByLabelText('Team *'), 't1')
  const options = within(screen.getByLabelText('Competition *')).getAllByRole('option').map(o => (o as HTMLOptionElement).value)
  expect(options).toEqual(['', 'league', 'cup', 'friendly'])
})

it('choosing the competition first picks the only team entered in it', async () => {
  render(<Page />)
  await screen.findByRole('option', { name: /League/ })
  await userEvent.selectOptions(screen.getByLabelText('Competition *'), 'league')
  expect(screen.getByLabelText('Team *')).toHaveValue('t1')
})

it('changing to a team of the other kind clears a competition it cannot play in', async () => {
  await fill('t1', 'league')
  await userEvent.selectOptions(screen.getByLabelText('Team *'), 't2')
  expect(screen.getByLabelText('Competition *')).toHaveValue('')
})

it('a friendly does not keep the free-hit rule of a competition chosen before it', async () => {
  await fill('t1', 'cup')
  const box = screen.getByRole('checkbox', { name: 'Free hit after no-ball' })
  expect(box).not.toBeChecked()
  await userEvent.selectOptions(screen.getByLabelText('Competition *'), 'friendly')
  expect(box).toBeChecked()
})

it('refuses a friendly with impossible overs', async () => {
  await fill('t1', 'friendly')
  await userEvent.clear(screen.getByLabelText('Overs per innings'))
  await submit()
  expect(m.createFixture).not.toHaveBeenCalled()
})

it('a club without teams is told where to add one', async () => {
  m.teams = []
  const { unmount } = render(<Page />)
  expect(await screen.findByRole('link', { name: /Add one in Teams/ })).toHaveAttribute('href', '/admin/teams')
  unmount()
  m.caps = ['coach']
  render(<Page />)
  expect(await screen.findByTestId('no-teams')).toHaveTextContent('Ask an admin')
})

it('a coach limited to their own teams is offered those only, and told when they have none', async () => {
  m.caps = ['coach']
  m.coached = ['t2']
  const { unmount } = render(<Page />)
  await screen.findByRole('option', { name: /U13/ })
  expect(screen.queryByRole('option', { name: /1st XI/ })).toBeNull()
  unmount()
  m.coached = []
  render(<Page />)
  expect(await screen.findByTestId('no-team-yet')).toBeInTheDocument()
  expect(screen.queryByTestId('no-teams')).toBeNull()
})
