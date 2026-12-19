import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ modules: [] as string[] | null, xi: vi.fn() }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/lib/db/availability', () => ({ getAnnouncedXi: m.xi }))
vi.mock('./ShareLinks', () => ({ default: () => null }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'),
  useModules: () => m.modules,
  useClub: () => ({ name: 'Riverside CC', shortName: 'RCC', timezone: 'Africa/Johannesburg' }),
}))

import AnnouncedXi from './AnnouncedXi'

const match = { id: 'm1', match_date: '2026-12-20T08:00:00Z', opponent: { canonical_name: 'Hillside' }, ground: null }
beforeEach(() => { m.xi.mockReset().mockResolvedValue([{ player_id: 'p1', name: 'Pat Player', role: 'player', position: 1, status: 'selected' }]) })

it('shows the announced team only while team management is on', async () => {
  m.modules = ['team_management']
  const { unmount } = render(<AnnouncedXi match={match} />)
  expect(await screen.findByText(/Pat Player/)).toBeInTheDocument()
  unmount()
  m.modules = []; m.xi.mockClear()
  render(<AnnouncedXi match={match} />)
  await new Promise(r => setTimeout(r, 20))
  expect(m.xi).not.toHaveBeenCalled()
})
