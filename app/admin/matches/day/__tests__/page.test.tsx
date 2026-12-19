import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

const comp = (o: object) => ({ is_active: true, category: 'junior', match_format: 'odi', overs_per_innings: 30, xi_size: 11, last_man_stands: false, max_overs_per_bowler: 6, free_hit_on_no_ball: false, ...o })
const team = (id: string, name: string, entries: string[] = [], category = 'junior') => ({ id, name, category, age_group: null, is_active: true, matchCount: 0, entries: entries.map((c) => ({ competition: { id: c, name: c, season_id: 's1' } })) })
const m = vi.hoisted(() => ({ push: vi.fn(), createFixtures: vi.fn(), between: vi.fn(), coached: null as string[] | null, caps: ['admin'] }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: m.push }) }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useClubStatus: () => ({ readOnly: false }), useModules: () => null, useSession: () => ({ userId: 'u', capabilities: m.caps, coachedTeamIds: m.coached }) }))
vi.mock('@/lib/db/cricket', () => ({ createFixtures: m.createFixtures, listMatchesBetween: m.between }))
vi.mock('@/lib/db/club', async (orig) => ({
  ...(await orig<typeof import('@/lib/db/club')>()),
  listSeasons: async () => [{ id: 's1', name: '2026/27', is_active: true }],
  listOpponents: async () => [{ id: 'o1', canonical_name: 'Northcliff High' }, { id: 'o2', canonical_name: 'Parktown Boys' }],
  listGrounds: async () => [{ id: 'g1', name: 'Main oval' }, { id: 'g2', name: 'B field' }],
  listTeams: async () => [team('a', 'U13A', ['league']), team('b', 'U14A', ['league', 'cup']), team('c', '1st XI', [], 'senior'), { ...team('d', 'Old'), is_active: false }],
  getClubSettings: async () => ({ default_scoring_mode: 'club', default_xi_size: 11 }),
  getEntitlements: async () => null,
  listCompetitions: async () => [comp({ id: 'league', name: 'League' }), comp({ id: 'cup', name: 'Cup' })],
}))
import Page from '../page'

beforeEach(() => {
  vi.clearAllMocks()
  m.coached = null
  m.between.mockResolvedValue([])
  m.createFixtures.mockResolvedValue(undefined)
})
const row = (name: string) => within(screen.getByRole('region', { name }))
async function start() {
  render(<Page />)
  const top = within(await screen.findByRole('region', { name: 'For every team' }))
  await userEvent.type(top.getByLabelText('Date *'), '2027-01-16')
  await userEvent.type(top.getByLabelText('Start time'), '08:30')
  await userEvent.selectOptions(top.getByLabelText('Opponent'), 'o1')
  await userEvent.selectOptions(top.getByLabelText('Ground'), 'g1')
  return top
}

it('adds every ticked team in one go, each with its own changes', async () => {
  const top = await start()
  await userEvent.click(screen.getByRole('checkbox', { name: /U13A/ }))
  await userEvent.click(screen.getByRole('checkbox', { name: /1st XI/ }))
  await userEvent.selectOptions(row('1st XI').getByLabelText('Competition *'), 'friendly')
  await userEvent.selectOptions(row('1st XI').getByLabelText('Opponent *'), 'o2')
  await userEvent.selectOptions(row('1st XI').getByLabelText('We are playing'), 'away')
  // The shared opponent changes afterwards: only the row without its own follows.
  await userEvent.selectOptions(top.getByLabelText('Opponent'), 'o1')
  await userEvent.dblClick(screen.getByRole('button', { name: 'Add 2 fixtures' }))
  await waitFor(() => expect(m.push).toHaveBeenCalledWith('/admin/matches'))
  expect(m.createFixtures).toHaveBeenCalledTimes(1)
  const when = new Date('2027-01-16T08:30').toISOString()
  expect(m.createFixtures.mock.calls[0][1]).toEqual([
    expect.objectContaining({ team_id: 'a', competition_id: 'league', opponent_id: 'o1', ground_id: 'g1', match_date: when, our_team_side: 'home', overs_per_innings: 30, free_hit_on_no_ball: false, season_id: 's1' }),
    expect.objectContaining({ team_id: 'c', competition_id: null, opponent_id: 'o2', ground_id: 'g1', match_date: when, our_team_side: 'away', overs_per_innings: 20, match_format: 't20', free_hit_on_no_ball: true }),
  ])
})

it('a team in several competitions is asked which; the message names the team and nothing is saved', async () => {
  await start()
  await userEvent.click(screen.getByRole('checkbox', { name: /U14A/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Add 1 fixture' }))
  expect(screen.getByRole('alert')).toHaveTextContent('U14A needs a competition (or Friendly).')
  expect(m.createFixtures).not.toHaveBeenCalled()
})

it('says when a team already plays that day, and a refused save keeps the ticks', async () => {
  m.between.mockResolvedValue([{ id: 'm1', team_id: 'a', opponent: { canonical_name: 'Rovers' } }])
  m.createFixtures.mockRejectedValue(new Error('x'))
  await start()
  expect(await row('U13A').findByText('Already plays Rovers on this day.')).toBeVisible()
  await userEvent.click(screen.getByRole('checkbox', { name: /U13A/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Add 1 fixture' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No fixtures were added.')
  expect(screen.getByRole('checkbox', { name: /U13A/ })).toBeChecked()
  expect(screen.getByRole('button', { name: 'Add 1 fixture' })).toBeEnabled()
})

it('offers a limited coach their own teams, and nobody a retired one', async () => {
  m.coached = ['b']
  render(<Page />)
  await screen.findByRole('region', { name: 'U14A' })
  expect(screen.getAllByRole('checkbox')).toHaveLength(1)
})

it('a start time being retyped does not snap back; left empty, it follows the top again', async () => {
  await start()
  await userEvent.click(screen.getByRole('checkbox', { name: /U13A/ }))
  const time = row('U13A').getByLabelText('Start time *')
  await userEvent.clear(time)
  expect(time).toHaveValue('')
  await userEvent.type(time, '09:45')
  expect(time).toHaveValue('09:45')
  await userEvent.clear(time)
  await userEvent.tab()
  expect(time).toHaveValue('08:30')
})
