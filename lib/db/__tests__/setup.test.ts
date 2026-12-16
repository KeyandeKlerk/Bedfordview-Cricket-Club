import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ overview: vi.fn(), juniors: true }))
vi.mock('../club', () => ({
  getClubSettings: async () => ({ logo_url: null, contact_email: null, bank_account_number: null, bank_name: null }),
  getEntitlements: async () => ({}),
  hasFeature: (_e: unknown, f: string) => (f === 'juniors' ? m.juniors : true),
  listCompetitions: vi.fn(), listOpponents: vi.fn(), listSeasons: vi.fn(),
}))
vi.mock('../people', () => ({ listRoles: async () => [], listPlayersAdmin: vi.fn() }))
vi.mock('../safeguarding', () => ({ listSafeguardingOverview: m.overview }))

import { getSetupAdminFacts } from '../setup'
import type { Db } from '../types'

const ok = async () => (await getSetupAdminFacts({} as Db))!.safeguardingOk

describe('getSetupAdminFacts: safeguarding step (P4-15)', () => {
  beforeEach(() => { m.overview.mockReset(); m.juniors = true })

  it('is not done when the register cannot be read', async () => {
    m.overview.mockRejectedValue(new Error('network'))
    expect(await ok()).toBe(false)
  })

  it('is done only when everyone is valid or expiring', async () => {
    m.overview.mockResolvedValue([{ status: 'valid' }, { status: 'expiring' }])
    expect(await ok()).toBe(true)
    m.overview.mockResolvedValue([{ status: 'valid' }, { status: 'missing' }])
    expect(await ok()).toBe(false)
    m.overview.mockResolvedValue([{ status: 'expired' }])
    expect(await ok()).toBe(false)
  })

  it('does not read the register when the juniors feature is off', async () => {
    m.juniors = false
    expect(await ok()).toBe(true)
    expect(m.overview).not.toHaveBeenCalled()
  })
})
