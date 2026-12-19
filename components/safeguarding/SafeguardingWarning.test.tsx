import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ modules: ['juniors'] as string[] | null, get: vi.fn() }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/lib/db/safeguarding', () => ({ getMySafeguarding: m.get }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useModules: () => m.modules }))

import SafeguardingWarning from './SafeguardingWarning'

beforeEach(() => {
  m.modules = ['juniors']
  m.get.mockReset().mockResolvedValue({ status: 'missing', missing: ['nrso'], checks: [], require_for_junior_coaching: true })
})

it('warns a coach whose checks are not clear', async () => {
  render(<SafeguardingWarning context="picking junior teams" />)
  expect(await screen.findByTestId('safeguarding-warning')).toHaveTextContent('not on record')
})

it('is silent while the juniors module is off (its page is closed)', async () => {
  m.modules = []
  render(<SafeguardingWarning context="picking junior teams" />)
  await new Promise(r => setTimeout(r, 20))
  expect(m.get).not.toHaveBeenCalled()
  expect(screen.queryByTestId('safeguarding-warning')).toBeNull()
})
