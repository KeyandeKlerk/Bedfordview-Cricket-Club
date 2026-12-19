import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useClubStatus: () => ({ readOnly: false }) }))
vi.mock('@/lib/db/age-groups', () => ({ getAgeSettings: async () => ({ bands: [{ label: 'U12', under: 12 }], cutoffMonth: 9, cutoffDay: 1 }) }))
vi.mock('@/lib/db/club', async (orig) => ({
  ...(await orig<typeof import('@/lib/db/club')>()),
  listSeasons: async () => [{ id: 's1', name: '2026/27', is_active: true }],
  listCompetitions: async () => [{
    id: 'c1', name: 'Junior League', season_id: 's1', type: 'league', overs_per_innings: 20, match_format: 'club',
    is_active: true, category: 'junior', age_group: 'U13', xi_size: 11, last_man_stands: false, free_hit_on_no_ball: true, max_overs_per_bowler: null,
  }],
}))

import Page from '../page'

it('a competition on an age group removed from the settings shows it, instead of "Any age group" (P4-15)', async () => {
  render(<Page />)
  await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))
  const select = screen.getByLabelText<HTMLSelectElement>('Age group')
  expect(select.value).toBe('U13')
  expect(select.selectedOptions[0]).toHaveTextContent('U13 (no longer in settings)')
})
