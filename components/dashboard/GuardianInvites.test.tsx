import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { wordsFor } from '@/lib/wording'

const m = vi.hoisted(() => ({ list: vi.fn(), accept: vi.fn(), decline: vi.fn() }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/lib/db/people', () => ({ listMyGuardianInvites: m.list, acceptGuardianInvite: m.accept, declineGuardianInvite: m.decline }))
vi.mock('@/components/layout/SessionProvider', () => ({ useSession: () => ({ userId: 'u' }), useClub: () => ({ name: 'Parktown High' }), useClubStatus: () => ({ readOnly: false }), useWords: () => wordsFor('school') }))
import GuardianInvites from './GuardianInvites'

beforeEach(() => {
  vi.clearAllMocks()
  m.list.mockResolvedValue([{ player_id: 'p1', first_name: 'Thabo', last_initial: 'D', waiting: true }])
})

it('agreeing needs the tick, and records who agreed', async () => {
  const answered = vi.fn()
  render(<GuardianInvites onAnswered={answered} />)
  const agree = await screen.findByRole('button', { name: 'I agree' })
  expect(agree).toBeDisabled()
  await userEvent.selectOptions(screen.getByLabelText('I am the child’s'), 'guardian')
  await userEvent.click(screen.getByRole('checkbox', { name: /consent to the school processing/ }))
  await userEvent.click(agree)
  expect(await screen.findByRole('status')).toHaveTextContent('Thabo D. is confirmed')
  expect(m.accept.mock.calls[0].slice(1, 3)).toEqual(['p1', 'guardian'])
  expect(answered).toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: 'I agree' })).toBeNull()
})

it('saying no asks first', async () => {
  render(<GuardianInvites />)
  await userEvent.click(await screen.findByRole('button', { name: /Not my child/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(m.decline).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: /Not my child/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Do not agree' }))
  await waitFor(() => expect(m.decline).toHaveBeenCalledTimes(1))
})

it('shows nothing without invitations, and keeps the question when saving fails', async () => {
  m.list.mockResolvedValueOnce([])
  const { container, unmount } = render(<GuardianInvites />)
  await waitFor(() => expect(m.list).toHaveBeenCalled())
  expect(container).toBeEmptyDOMElement()
  unmount()
  m.accept.mockRejectedValue(new Error('x'))
  render(<GuardianInvites />)
  await userEvent.click(await screen.findByRole('checkbox'))
  await userEvent.click(screen.getByRole('button', { name: 'I agree' }))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.getByRole('button', { name: 'I agree' })).toBeEnabled()
})
