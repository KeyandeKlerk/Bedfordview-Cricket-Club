import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { wordsFor } from '@/lib/wording'

const m = vi.hoisted(() => ({ save: vi.fn(), modules: null as string[] | null }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/lib/db/people', () => ({ importLearners: m.save }))
vi.mock('@/lib/db/club', async (orig) => ({
  ...(await orig<typeof import('@/lib/db/club')>()),
  listSeasons: async () => [{ id: 'old', name: '2025', is_active: false }, { id: 's', name: '2026', is_active: true }],
  listTeams: async () => [{ id: 'a', name: 'U13A', category: 'junior', is_active: true }, { id: 'x', name: 'Retired', category: 'junior', is_active: false }],
}))
vi.mock('@/components/layout/SessionProvider', () => ({ useClubStatus: () => ({ readOnly: false }), useModules: () => m.modules, useWords: () => wordsFor('school') }))
import Page from '../page'

const HEAD = 'First name\tSurname\tDate of birth\tTeam\tGuardian email\n'
const paste = async (text: string) => {
  render(<Page />)
  await waitFor(() => expect(screen.getByLabelText(/paste them here/)).toBeEnabled())
  fireEvent.change(screen.getByLabelText(/paste them here/), { target: { value: text } })
}
beforeEach(() => { vi.clearAllMocks(); m.modules = null })

it('shows what was read, imports once, and says what happened', async () => {
  m.save.mockResolvedValue({ added: 2, matched: 0, squads: 1, invited: 1, emailed: 0 })
  await paste(`${HEAD}Thabo\tDlamini\t5/3/2014\tU13A\tmum@home.test\nSipho\tNkosi\t2014-02-01\t\t\n`)
  expect(screen.getByText('5 March 2014')).toBeVisible()
  await userEvent.dblClick(screen.getByRole('button', { name: 'Import 2 rows' }))
  expect(await screen.findByRole('status')).toHaveTextContent(/2 new learners added.*1 guardian invitation recorded, 0 emails sent.*No emails went out/)
  expect(m.save).toHaveBeenCalledTimes(1)
  expect(m.save.mock.calls[0].slice(1)).toEqual(['s', [
    { first_name: 'Thabo', last_name: 'Dlamini', date_of_birth: '2014-03-05', team_id: 'a', guardian_email: 'mum@home.test' },
    { first_name: 'Sipho', last_name: 'Nkosi', date_of_birth: '2014-02-01', team_id: null, guardian_email: null },
  ]])
})

it('a row with a problem stops the import and comes first', async () => {
  await paste(`${HEAD}Thabo\tDlamini\t5/3/2014\tU13A\t\nSipho\tNkosi\t2014-02-01\tRetired\t\n`)
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('No team called “Retired”')
  expect(screen.getByRole('button', { name: 'Fix the marked rows first' })).toBeDisabled()
})

it('says which headings are missing, and keeps the sheet when saving fails', async () => {
  m.save.mockRejectedValue(new Error('x'))
  await paste('Name\tGrade\nThabo\t7')
  expect(screen.getByRole('alert')).toHaveTextContent('These headings are missing: Surname, Date of birth.')
  fireEvent.change(screen.getByLabelText(/paste them here/), { target: { value: `${HEAD}Thabo\tDlamini\t5/3/2014\t\t` } })
  await userEvent.click(screen.getByRole('button', { name: 'Import 1 row' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was imported.')
  expect(screen.getByRole('button', { name: 'Import 1 row' })).toBeEnabled()
})

it('without squads the team column is left out', async () => {
  m.modules = ['juniors']
  await paste(`${HEAD}Thabo\tDlamini\t5/3/2014\tNo such team\t\n`)
  expect(screen.getByRole('button', { name: 'Import 1 row' })).toBeEnabled()
  expect(screen.queryByLabelText('Season for the teams')).toBeNull()
})

it('an Excel file is refused with what to do; an old-encoding CSV keeps its accents', async () => {
  await paste('')
  const input = screen.getByLabelText(/Choose a CSV file/)
  await userEvent.upload(input, new File(['x'], 'list.xlsx'), { applyAccept: false })
  expect(await screen.findByRole('alert')).toHaveTextContent('Save it as CSV first')
  const bytes = new Uint8Array([...'First name;Surname;Date of birth\nRen'].map((c) => c.charCodeAt(0)).concat(0xe9, ...[...'e;Zulu;2014-01-01'].map((c) => c.charCodeAt(0))))
  await userEvent.upload(input, new File([bytes], 'list.csv'))
  expect(await screen.findByText(/Renée Zulu/)).toBeVisible()
})
