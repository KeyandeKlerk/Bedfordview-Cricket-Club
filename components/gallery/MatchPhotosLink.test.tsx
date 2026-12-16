import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ modules: [] as string[] | null, albums: vi.fn() }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/lib/db/gallery', () => ({ listPublicAlbumsForMatch: m.albums }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useModules: () => m.modules }))

import MatchPhotosLink from './MatchPhotosLink'

beforeEach(() => { m.albums.mockReset().mockResolvedValue([{ album: { id: 'a1', title: 'Final' }, photoCount: 3 }]) })

it('links to the match photos only while media is on', async () => {
  m.modules = ['media']
  const { unmount } = render(<MatchPhotosLink matchId="m1" />)
  expect(await screen.findByRole('link', { name: /Photos: Final/ })).toBeInTheDocument()
  unmount()
  m.modules = []; m.albums.mockClear()
  render(<MatchPhotosLink matchId="m1" />)
  await new Promise(r => setTimeout(r, 20))
  expect(m.albums).not.toHaveBeenCalled()
})
