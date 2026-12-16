import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ asked: vi.fn(), teams: vi.fn(async (): Promise<object[]> => []), matches: [] as object[], submit: vi.fn(async () => {}), window: { id: 'w', title: 'Sat', starts_on: '2030-01-01', ends_on: '2030-01-02', deadline: '2030-01-01T10:00:00Z', team_ids: ['t'] as string[] | null } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ windowId: 'w' }), useRouter: () => ROUTER }))
const ROUTER = { push: () => {} }
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useSession: () => ({ userId: 'u', playerId: 'me' }), useClub: () => ({ name: 'Club' }), useClubStatus: () => ({ readOnly: false }) }))
vi.mock('@/lib/db/people', () => ({ listMyDependants: async () => [{ id: 'one', first_name: 'Kid', last_name: 'One', user_id: null }, { id: 'two', first_name: 'Kid', last_name: 'Two', user_id: null }] }))
vi.mock('@/lib/db/squads', () => ({ listAsked: m.asked, listPlayerTeams: m.teams }))
vi.mock('@/lib/db/availability', () => ({ getWindow: async () => m.window, listWindowMatches: async () => m.matches, getMyAvailability: async () => [], submitAvailability: vi.fn(), submitMatchAvailability: m.submit }))

import Page from '../page'

beforeEach(() => { vi.clearAllMocks(); m.window.team_ids = ['t']; m.matches = [] })

it('a guardian answers for the children who were asked, not the others', async () => {
  m.asked.mockResolvedValue([{ window_id: 'w', player_id: 'one' }, { window_id: 'w', player_id: 'two' }])
  render(<Page />)
  expect(await screen.findByText('Kid One')).toBeInTheDocument()
  expect(screen.getByText('Kid Two')).toBeInTheDocument()
  expect(screen.queryByText('You')).toBeNull()
})

it('someone who was not asked is told so and can still answer', async () => {
  m.asked.mockResolvedValue([])
  render(<Page />)
  expect(await screen.findByText(/sent to other teams/i)).toBeInTheDocument()
  expect(screen.getByText('You')).toBeInTheDocument()
})

it('a request to everyone needs no check', async () => {
  m.window.team_ids = null
  render(<Page />)
  expect(await screen.findByText('You')).toBeInTheDocument()
  expect(m.asked).not.toHaveBeenCalled()
})

it('a child is asked about their own team\'s match only, and the answer is for that match', async () => {
  const match = (id: string, opp: string, team: string) => ({ id, match_date: '2030-01-01T08:00:00Z', team: { id: team, name: team, category: 'senior' }, competition: null, opponent: { canonical_name: opp } })
  m.window.team_ids = ['first', 'kids']
  m.matches = [match('m1', 'Riverside', 'first'), match('m2', 'Hillcrest', 'kids')]
  m.asked.mockResolvedValue([{ window_id: 'w', player_id: 'one' }])
  m.teams.mockResolvedValue([{ player_id: 'one', team_id: 'kids' }])
  render(<Page />)
  expect(await screen.findByText(/Hillcrest/)).toBeInTheDocument()
  expect(screen.queryByText(/Riverside/)).toBeNull()
  await userEvent.click(screen.getAllByRole('button', { name: /Available/ })[0])
  expect(m.submit).toHaveBeenCalledWith(expect.anything(), 'w', 'one', 'm2', 'available', undefined)
})
