import { render, screen, within } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

const team = (o: object) => ({ short_name: null, age_group: null, is_active: true, sort_order: 0, entries: [], matchCount: 0, ...o })
const m = vi.hoisted(() => ({ readOnly: false, modules: null as string[] | null, confirm: vi.fn(), db: { listTeams: vi.fn(), createTeam: vi.fn(), updateTeam: vi.fn(), deleteTeam: vi.fn(), mergeTeams: vi.fn(), listCoaches: vi.fn(), coachesAreLimited: vi.fn(), saveTeamCoaches: vi.fn() } }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useClubStatus: () => ({ readOnly: m.readOnly }), useModules: () => m.modules }))
vi.mock('@/components/ui/ConfirmDialog', () => ({ useConfirm: () => [null, m.confirm] }))
vi.mock('@/lib/db/age-groups', () => ({ getAgeSettings: async () => ({ bands: [{ label: 'U13', under: 13 }], cutoffMonth: 9, cutoffDay: 1 }) }))
vi.mock('@/lib/db/club', () => m.db)

import Page from '../page'

beforeEach(() => {
  vi.clearAllMocks()
  m.readOnly = false
  m.modules = null
  localStorage.clear()
  m.confirm.mockResolvedValue(true)
  m.db.listCoaches.mockResolvedValue([{ user_id: 'u1', name: 'Chris Coach', team_ids: ['b'] }, { user_id: 'u2', name: 'Sam Coach', team_ids: [] }])
  m.db.coachesAreLimited.mockResolvedValue(false)
  m.db.listTeams.mockResolvedValue([
    team({ id: 'a', name: 'Premier League', category: 'senior', matchCount: 19, entries: [{ competition: { id: 'c1', name: 'Premier League', season_id: 's1' } }, { competition: { id: 'c2', name: 'Premier League', season_id: 's2' } }] }),
    team({ id: 'b', name: 'Cup', category: 'senior', matchCount: 1 }),
    team({ id: 'c', name: 'U13 A', category: 'junior', age_group: 'U13' }),
  ])
})
const row = async (name: string) => (await screen.findByText(name, { selector: 'td *, td' })).closest('tr')!

it('asks the admin to review teams while a category has several, and lists each competition once', async () => {
  render(<Page />)
  expect(await screen.findByTestId('review-teams')).toHaveTextContent(/merge/i)
  expect(within(await row('Cup')).getByText('1 match')).toBeInTheDocument()
  expect(screen.getAllByText('Premier League')).toHaveLength(2) // the team, and the competition once for two seasons
})

it('merging offers only teams of the same kind, says what will happen, then does it', async () => {
  m.db.mergeTeams.mockResolvedValue(1)
  render(<Page />)
  await userEvent.click(within(await row('Cup')).getByRole('button', { name: 'Merge Cup' }))
  const select = screen.getByLabelText('Merge Cup into')
  expect(within(select).getAllByRole('option').map(o => o.textContent)).toEqual(['Choose a team', 'Premier League'])
  await userEvent.selectOptions(select, 'a')
  await userEvent.click(screen.getByRole('button', { name: 'Merge' }))
  expect(JSON.stringify(m.confirm.mock.calls[0])).toMatch(/1 match.*Premier League.*calendar/)
  expect(m.db.mergeTeams).toHaveBeenCalledWith(expect.anything(), 'b', 'a')
  expect(m.db.listTeams).toHaveBeenCalledTimes(2)
})

it('a merge that is not confirmed does nothing', async () => {
  m.confirm.mockResolvedValue(false)
  render(<Page />)
  await userEvent.click(within(await row('Cup')).getByRole('button', { name: 'Merge Cup' }))
  await userEvent.selectOptions(screen.getByLabelText('Merge Cup into'), 'a')
  await userEvent.click(screen.getByRole('button', { name: 'Merge' }))
  expect(m.db.mergeTeams).not.toHaveBeenCalled()
})

it('only a team without matches can be deleted', async () => {
  render(<Page />)
  expect(within(await row('Cup')).queryByRole('button', { name: /Delete/ })).toBeNull()
  await userEvent.click(within(await row('U13 A')).getByRole('button', { name: 'Delete U13 A' }))
  expect(m.db.deleteTeam).toHaveBeenCalledWith(expect.anything(), 'c')
})

it('editing moves to the form, so it is not missed below the fold', async () => {
  render(<Page />)
  await userEvent.click(within(await row('Cup')).getByRole('button', { name: 'Edit Cup' }))
  expect(screen.getByLabelText('Team name *')).toHaveFocus()
})

it('marks retired teams in the merge list', async () => {
  m.db.listTeams.mockResolvedValue([team({ id: 'a', name: 'Old', category: 'senior', is_active: false }), team({ id: 'b', name: 'Cup', category: 'senior' })])
  render(<Page />)
  await userEvent.click(within(await row('Cup')).getByRole('button', { name: 'Merge Cup' }))
  expect(screen.getByRole('option', { name: 'Old (retired)' })).toBeInTheDocument()
})

it('the review note can be dismissed for good', async () => {
  const { unmount } = render(<Page />)
  await userEvent.click(await screen.findByRole('button', { name: 'These are right' }))
  expect(screen.queryByTestId('review-teams')).toBeNull()
  unmount()
  render(<Page />)
  await row('Cup')
  expect(screen.queryByTestId('review-teams')).toBeNull()
})

it('a list that cannot be read is not shown as "no teams"', async () => {
  m.db.listTeams.mockRejectedValue(new Error('x'))
  render(<Page />)
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.queryByText(/No teams yet/)).toBeNull()
})

it('adds a team', async () => {
  render(<Page />)
  await userEvent.click(await screen.findByRole('button', { name: '+ Add team' }))
  await userEvent.type(screen.getByLabelText('Team name *'), '  2nd XI ')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(m.db.createTeam).toHaveBeenCalledWith(expect.anything(), { name: '2nd XI', short_name: null, category: 'senior', age_group: null, is_active: true })
})

it('warns that changing senior to junior moves past statistics', async () => {
  render(<Page />)
  await userEvent.click(within(await row('Cup')).getByRole('button', { name: 'Edit Cup' }))
  await userEvent.selectOptions(screen.getByLabelText('Senior or junior'), 'junior')
  expect(screen.getByText(/statistics of its 1 match/i)).toBeInTheDocument()
})

it('a suspended club cannot change teams', async () => {
  m.readOnly = true
  render(<Page />)
  expect(await screen.findByRole('button', { name: '+ Add team' })).toBeDisabled()
})

it('links to each team\'s squad, unless team management is off', async () => {
  const { unmount } = render(<Page />)
  expect(within(await row('Cup')).getByRole('link', { name: 'Squad of Cup' })).toHaveAttribute('href', '/admin/squads?team=b')
  unmount()
  m.modules = ['shop']
  render(<Page />)
  expect(within(await row('Cup')).queryByRole('link')).toBeNull()
})

it('shows and saves who coaches a team', async () => {
  render(<Page />)
  expect(within(await row('Cup')).getByTestId('team-coaches')).toHaveTextContent('Coached by Chris Coach')
  expect(screen.queryByTestId('coaches-without-team')).toBeNull()
  await userEvent.click(within(await row('Cup')).getByRole('button', { name: 'Coaches of Cup' }))
  expect(screen.getByRole('checkbox', { name: 'Chris Coach' })).toBeChecked()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Sam Coach' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save coaches' }))
  expect(m.db.saveTeamCoaches).toHaveBeenCalledWith(expect.anything(), 'b', ['u1', 'u2'], ['u1'])
  expect(m.db.listCoaches).toHaveBeenCalledTimes(2)
})

it('names the coaches who can do nothing while the club limits them', async () => {
  m.db.coachesAreLimited.mockResolvedValue(true)
  render(<Page />)
  expect(await screen.findByTestId('coaches-without-team')).toHaveTextContent('Sam Coach coaches no team yet')
})
