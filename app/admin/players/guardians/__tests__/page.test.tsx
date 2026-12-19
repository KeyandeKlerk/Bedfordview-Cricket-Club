import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { wordsFor } from '@/lib/wording'

const m = vi.hoisted(() => ({ list: vi.fn(), invite: vi.fn(), remind: vi.fn() }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/lib/db/people', () => ({ listGuardianInvites: m.list, inviteGuardian: m.invite, remindGuardians: m.remind }))
vi.mock('@/components/layout/SessionProvider', () => ({ useClubStatus: () => ({ readOnly: false }), useWords: () => wordsFor('school') }))
import Page from '../page'

const row = (o: object) => ({ player_id: 'p', first_name: 'Thabo', last_name: 'Dlamini', teams: ['U13A'], email: 'mum@home.test', status: 'invited', emailed_at: null, waiting: true, ...o })
beforeEach(() => { vi.clearAllMocks(); m.list.mockResolvedValue([row({}), row({ player_id: 'q', first_name: 'Sipho', email: null, status: 'no_email' })]) })

it('adds a missing address and says whether an email went out', async () => {
  m.invite.mockResolvedValue(true)
  render(<Page />)
  const sipho = within(await screen.findByRole('listitem', { name: 'Sipho Dlamini' }))
  await userEvent.click(sipho.getByRole('button', { name: /Add address/ }))
  await userEvent.type(sipho.getByLabelText('Guardian email for Sipho Dlamini'), 'dad@home.test')
  await userEvent.click(sipho.getByRole('button', { name: 'Send invitation' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Email sent to dad@home.test.')
  expect(m.invite.mock.calls[0].slice(1)).toEqual(['q', 'dad@home.test'])
})

it('reminds everyone waiting', async () => {
  m.remind.mockResolvedValue(1)
  render(<Page />)
  await userEvent.click(await screen.findByRole('button', { name: 'Remind everyone waiting' }))
  expect(await screen.findByRole('status')).toHaveTextContent('1 reminder sent.')
})
