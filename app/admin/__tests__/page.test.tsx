import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ caps: [] as string[], modules: [] as string[] | null, openOrders: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createServerDb: async () => ({}) }))
vi.mock('@/lib/db/session', () => ({ getSession: async () => ({ capabilities: m.caps }) }))
vi.mock('@/lib/db/setup', () => ({ getSetupCheckData: async () => null }))
vi.mock('@/lib/db/commerce', () => ({ hasOpenOrders: m.openOrders }))
vi.mock('@/lib/modules-server', () => ({ getEnabledModules: async () => m.modules }))

import AdminHome from '../page'

beforeEach(() => { m.caps = ['shop']; m.modules = []; m.openOrders.mockReset().mockResolvedValue(false) })

it('a shop user whose shop is off, with nothing open, gets a plain message instead of an empty page', async () => {
  render(await AdminHome())
  expect(screen.getByText('Nothing to manage here at the moment.')).toBeInTheDocument()
})

it('orders still open keep the Orders entry', async () => {
  m.openOrders.mockResolvedValue(true)
  render(await AdminHome())
  expect(screen.getByRole('link', { name: 'Orders' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Products' })).toBeNull()
})

it('open orders are only looked up when they matter', async () => {
  m.modules = ['shop']
  render(await AdminHome())
  m.caps = ['coach']; m.modules = []
  render(await AdminHome())
  expect(m.openOrders).not.toHaveBeenCalled()
})

it('a failed order lookup does not break the page', async () => {
  m.openOrders.mockRejectedValue(new Error('network'))
  render(await AdminHome())
  expect(screen.getByRole('link', { name: 'Orders' })).toBeInTheDocument()
})
