import { describe, expect, it, vi } from 'vitest'
import { wordsFor } from '@/lib/wording'
import { render, screen } from '@testing-library/react'

vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useClubStatus: () => ({ readOnly: false }) }))
vi.mock('@/lib/db/club', () => ({ listSeasons: () => Promise.resolve([]), createSeason: vi.fn(), updateSeason: vi.fn() }))

import SeasonsPage from '../page'

describe('Seasons form accessibility', () => {
  it('gives every create-season input an accessible name', () => {
    render(<SeasonsPage />)
    for (const name of ['Season name', 'Season start date', 'Season end date']) {
      expect(screen.getByLabelText(name)).toBeTruthy()
    }
  })
})
