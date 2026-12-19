import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import TodoList from '../_components/TodoList'
import type { AvailabilityTodo } from '@/lib/my-club'

const submitMatchAvailability = vi.fn(async (..._a: unknown[]) => {})
const submitAvailability = vi.fn(async (..._a: unknown[]) => {})
const confirmSelection = vi.fn(async (..._a: unknown[]) => {})
vi.mock('@/lib/db/availability', () => ({
  submitMatchAvailability: (...a: unknown[]) => submitMatchAvailability(...a),
  submitAvailability: (...a: unknown[]) => submitAvailability(...a),
  confirmSelection: (...a: unknown[]) => confirmSelection(...a),
}))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useClubStatus: () => ({ readOnly: false }) }))

const item = (o: Partial<AvailabilityTodo>): AvailabilityTodo => ({
  kind: 'availability', key: 'k1', windowId: 'w1', matchId: 'm1', playerId: 'p1', forName: null, windowTitle: 'Weekend 1',
  title: 'Firsts vs Riverside', detail: 'Sat 5 Jan, 10:00', deadline: '2030-01-03T10:00:00Z', ...o,
})

beforeEach(() => { vi.clearAllMocks() })

it('answers a match in place and links the request', async () => {
  render(<TodoList windows={[{ windowId: 'w1', title: 'Weekend 1', deadlineLabel: 'Thu 3 Jan', items: [item({})] }]} selections={[]} links={[]} />)
  expect(screen.getByRole('link', { name: /Weekend 1/ })).toHaveAttribute('href', '/availability/w1')
  fireEvent.click(screen.getByRole('button', { name: 'Maybe' }))
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Maybe'))
  expect(submitMatchAvailability).toHaveBeenCalledWith({}, 'w1', 'p1', 'm1', 'tentative')
})

it('a request without matches is answered for the whole window, named for the child', async () => {
  render(<TodoList windows={[{ windowId: 'w1', title: 'Weekend 1', deadlineLabel: 'Thu', items: [item({ matchId: null, forName: 'Jamie' })] }]} selections={[]} links={[]} />)
  expect(screen.getByRole('group', { name: /Jamie/ })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
  await waitFor(() => expect(submitAvailability).toHaveBeenCalledWith({}, 'w1', 'p1', 'available'))
})

it('confirms a selection; withdrawing opens the selection page', async () => {
  render(<TodoList windows={[]} links={[]} selections={[{ kind: 'selection', key: 's1', matchId: 'm1', playerId: 'p1', forName: null, title: 'Selected: Firsts vs Riverside', detail: 'Sat' }]} />)
  expect(screen.getByRole('link', { name: "Can't play" })).toHaveAttribute('href', '/selection/m1')
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
  await waitFor(() => expect(confirmSelection).toHaveBeenCalledWith({}, 'm1', 'p1'))
})

it('says when there is nothing to do', () => {
  render(<TodoList windows={[]} selections={[]} links={[]} />)
  expect(screen.getByText('Nothing to do right now.')).toBeInTheDocument()
})
