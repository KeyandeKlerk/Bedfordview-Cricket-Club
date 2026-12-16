import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createServerDb: async () => ({}) }))
vi.mock('@/lib/db/club', () => ({ listEnabledModules: m.list }))

import { getEnabledModules } from '../modules-server'

beforeEach(() => { m.list.mockReset() })

it('returns the modules that are on', async () => {
  m.list.mockResolvedValue(['shop'])
  expect(await getEnabledModules()).toEqual(['shop'])
})

it('is null, not an error, when the list cannot be read: the root layout needs it on every page', async () => {
  m.list.mockRejectedValue(new Error('network'))
  expect(await getEnabledModules()).toBeNull()
})
