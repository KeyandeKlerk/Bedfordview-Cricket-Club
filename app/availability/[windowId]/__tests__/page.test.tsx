import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ asked: vi.fn(), window: { id: 'w', title: 'Sat', starts_on: '2030-01-01', ends_on: '2030-01-02', deadline: '2030-01-01T10:00:00Z', team_ids: ['t'] as string[] | null } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ windowId: 'w' }), useRouter: () => ROUTER }))
const ROUTER = { push: () => {} }
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useSession: () => ({ userId: 'u', playerId: 'me' }), useClub: () => ({ name: 'Club' }), useClubStatus: () => ({ readOnly: false }) }))
vi.mock('@/lib/db/people', () => ({ listMyDependants: async () => [{ id: 'one', first_name: 'Kid', last_name: 'One', user_id: null }, { id: 'two', first_name: 'Kid', last_name: 'Two', user_id: null }] }))
vi.mock('@/lib/db/squads', () => ({ listAsked: m.asked }))
vi.mock('@/lib/db/availability', () => ({ getWindow: async () => m.window, listWindowMatches: async () => [], getMyAvailability: async () => [], submitAvailability: vi.fn(), submitMatchAvailability: vi.fn() }))

import Page from '../page'

beforeEach(() => { vi.clearAllMocks(); m.window.team_ids = ['t'] })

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
