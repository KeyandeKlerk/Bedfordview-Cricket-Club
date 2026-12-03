import { afterEach, describe, expect, it, vi } from 'vitest'

const inviteUser = vi.fn(async () => {})
const deleteAccount = vi.fn(async () => {})
vi.mock('@/lib/db/admin/accounts', () => ({ inviteUser, deleteAccount, listAccounts: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createServerDb: async () => ({}) }))

afterEach(() => { vi.unstubAllEnvs(); inviteUser.mockClear(); deleteAccount.mockClear() })

describe('account actions on a demo deployment (P3-5)', () => {
  it('invite and delete are refused without touching the service-role layer', async () => {
    vi.stubEnv('DEPLOYMENT_KIND', 'demo')
    const { inviteUserAction, deleteAccountAction } = await import('../actions')
    expect(await inviteUserAction('x@y.z')).toEqual({ ok: false, error: expect.stringMatching(/turned off on the demo/) })
    expect(await deleteAccountAction('u')).toEqual({ ok: false, error: expect.stringMatching(/turned off on the demo/) })
    expect(inviteUser).not.toHaveBeenCalled()
    expect(deleteAccount).not.toHaveBeenCalled()
  })
  it('work normally elsewhere', async () => {
    const { inviteUserAction } = await import('../actions')
    expect(await inviteUserAction('x@y.z')).toEqual({ ok: true, data: undefined })
    expect(inviteUser).toHaveBeenCalled()
  })
})
