import { render, screen, waitFor, within } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ readOnly: false, coached: null as string[] | null, team: '', confirm: vi.fn(), listSquad: vi.fn(), saveSquad: vi.fn(), listPlayersAdmin: vi.fn() }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(m.team ? { team: m.team } : {}) }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useClubStatus: () => ({ readOnly: m.readOnly }), useSession: () => ({ coachedTeamIds: m.coached }) }))
vi.mock('@/components/ui/ConfirmDialog', () => ({ useConfirm: () => [null, m.confirm] }))
vi.mock('@/lib/db/people', () => ({ listPlayersAdmin: m.listPlayersAdmin }))
vi.mock('@/lib/db/squads', () => ({ listTeamSquad: m.listSquad, saveSquad: m.saveSquad }))
vi.mock('@/lib/db/club', () => ({
  listTeams: async () => [
    { id: 'first', name: 'First XI', category: 'senior', is_active: true },
    { id: 'kids', name: 'U13 A', category: 'junior', is_active: true },
    { id: 'old', name: 'Old XI', category: 'senior', is_active: false },
  ],
  listSeasons: async () => [
    { id: 's1', name: '2025/26', start_date: '2025-09-01', is_active: false },
    { id: 's2', name: '2026/27', start_date: '2026-09-01', is_active: true },
  ],
}))

import Page from '../page'

const pl = (id: string, first_name: string, o = {}) => ({ id, first_name, last_name: 'Smith', is_junior: false, is_active: true, ...o })
const squads: Record<string, string[]> = {}
beforeEach(() => {
  vi.clearAllMocks()
  m.readOnly = false
  m.team = ''
  m.coached = null
  m.confirm.mockResolvedValue(true)
  for (const k of Object.keys(squads)) delete squads[k]
  m.listSquad.mockImplementation(async (_db: unknown, team: string, season: string) => squads[`${team}:${season}`] ?? [])
  m.saveSquad.mockImplementation(async (_db: unknown, t: string, s: string, ids: string[]) => { squads[`${t}:${s}`] = ids; return ids.length })
  m.listPlayersAdmin.mockImplementation(async (_db: unknown, o: { status: string; page: number }) => o.page ? [] : o.status === 'active'
    ? [pl('z', 'Zane'), pl('a', 'Adam'), pl('k', 'Kim', { is_junior: true })]
    : [pl('in', 'Ines', { is_active: false }), pl('new', 'Newby', { is_active: false })])
})
const names = () => screen.getAllByRole('checkbox').map(c => c.closest('label')!.textContent)

it('ticks players by first name for a team in the current season, and saves them', async () => {
  squads['first:s2'] = ['z']
  render(<Page />)
  expect(await screen.findByRole('checkbox', { name: /Zane/ })).toBeChecked()
  expect(names().map(n => n!.split(' ')[0])).toEqual(['Adam', 'Kim', 'Zane'])
  expect(screen.getByRole('checkbox', { name: /Kim.*Junior/ })).not.toBeChecked()
  // A retired team can still have a request out, so its squad can be corrected; it comes last.
  expect(within(screen.getByLabelText('Team')).getAllByRole('option').map(o => o.textContent)).toEqual(['First XI', 'U13 A (junior)', 'Old XI (retired)'])
  expect(screen.getByRole('button', { name: 'Save squad' })).toBeDisabled()
  await userEvent.click(screen.getByRole('checkbox', { name: /Adam/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Save squad' }))
  expect(m.saveSquad.mock.calls[0].slice(1, 3)).toEqual(['first', 's2'])
  expect([...m.saveSquad.mock.calls[0][3]].sort()).toEqual(['a', 'z'])
  expect(m.saveSquad.mock.calls[0][4]).toEqual(['z']) // what this page was showing, so the server can merge
  expect(await screen.findByRole('status')).toHaveTextContent('2 players')
})

it('a junior team offers juniors only', async () => {
  m.team = 'kids'
  render(<Page />)
  await screen.findByRole('checkbox', { name: /Kim/ })
  expect(screen.getAllByRole('checkbox')).toHaveLength(1)
})

it('keeps a squad member who is not active right now, and says so', async () => {
  squads['first:s2'] = ['in']
  render(<Page />)
  expect(await screen.findByRole('checkbox', { name: /Ines.*Not active/ })).toBeChecked()
  expect(screen.queryByRole('checkbox', { name: /Newby/ })).toBeNull()
})

it('an empty squad can start from last season; nothing is saved until Save', async () => {
  squads['first:s1'] = ['a', 'archived-since']
  render(<Page />)
  await userEvent.click(await screen.findByRole('button', { name: 'Copy the 2025/26 squad' }))
  expect(screen.getByRole('checkbox', { name: /Adam/ })).toBeChecked()
  expect(screen.getByRole('group', { name: 'Players' })).toHaveFocus() // the button is gone
  expect(m.saveSquad).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Save squad' }))
  expect(m.saveSquad.mock.calls[0][3]).toEqual(['a'])
})

it('asks before leaving unsaved changes for another team', async () => {
  m.confirm.mockResolvedValue(false)
  render(<Page />)
  await userEvent.click(await screen.findByRole('checkbox', { name: /Adam/ }))
  await userEvent.selectOptions(screen.getByLabelText('Team'), 'kids')
  expect(m.confirm).toHaveBeenCalled()
  expect(screen.getByLabelText('Team')).toHaveValue('first')
  expect(screen.getByRole('checkbox', { name: /Adam/ })).toBeChecked()
})

it('a failed save keeps the ticks and shows why', async () => {
  m.saveSquad.mockRejectedValue(new Error('x'))
  render(<Page />)
  await userEvent.click(await screen.findByRole('checkbox', { name: /Adam/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Save squad' }))
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: /Adam/ })).toBeChecked()
})

it('a squad that could not be read cannot be saved over', async () => {
  m.listSquad.mockRejectedValue(new Error('x'))
  render(<Page />)
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByRole('checkbox')).toBeNull())
  expect(screen.getByRole('button', { name: 'Save squad' })).toBeDisabled()
})

it('is read only while the club is suspended', async () => {
  m.readOnly = true
  render(<Page />)
  expect(await screen.findByRole('checkbox', { name: /Adam/ })).toBeDisabled()
})

it('the team and season cannot change while a save is under way', async () => {
  let finish = () => {}
  m.saveSquad.mockImplementation(() => new Promise<number>(r => { finish = () => r(1) }))
  render(<Page />)
  await userEvent.click(await screen.findByRole('checkbox', { name: /Adam/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Save squad' }))
  expect(screen.getByLabelText('Team')).toBeDisabled()
  expect(screen.getByLabelText('Season')).toBeDisabled()
  finish()
  await waitFor(() => expect(screen.getByLabelText('Team')).toBeEnabled())
})

it('after a save, shows the squad as the server has it, another coach\'s players included', async () => {
  m.saveSquad.mockImplementation(async () => { squads['first:s2'] = ['a', 'z']; return 2 })
  render(<Page />)
  await userEvent.click(await screen.findByRole('checkbox', { name: /Adam/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Save squad' }))
  expect(await screen.findByText('Saved: 2 players.')).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: /Zane/ })).toBeChecked()
})

it('a link for another team does not move a page with unsaved ticks to it', async () => {
  m.team = 'first'
  const { rerender } = render(<Page />)
  await userEvent.click(await screen.findByRole('checkbox', { name: /Adam/ }))
  m.team = 'kids'
  const reads = m.listPlayersAdmin.mock.calls.length
  rerender(<Page />)
  expect(m.listPlayersAdmin.mock.calls).toHaveLength(reads)
  expect(screen.getByLabelText('Team')).toHaveValue('first')
  expect(screen.getByRole('checkbox', { name: /Adam/ })).toBeChecked()
})

it('a coach limited to their own teams opens on theirs, whatever the link says', async () => {
  m.coached = ['kids']
  m.team = 'first'
  render(<Page />)
  expect(await screen.findByLabelText('Team')).toHaveValue('kids')
  expect(within(screen.getByLabelText('Team')).getAllByRole('option')).toHaveLength(1)
})

it('a coach without a team is told who can help', async () => {
  m.coached = []
  render(<Page />)
  expect(await screen.findByTestId('no-team-yet')).toBeInTheDocument()
  expect(screen.queryByLabelText('Team')).toBeNull()
})
