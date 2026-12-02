import { beforeAll, describe, it, expect } from 'vitest'
import { anonDb, loadAdminEnv, serviceDb, signInAs } from './helpers'
import { isDbError } from '@/lib/db/errors'
import { grantRole, listRoles } from '@/lib/db/people'
import { listAuditEvents } from '@/lib/db/audit'

beforeAll(() => loadAdminEnv())

describe('admin accounts', () => {
  it('coach_list_accounts_forbidden', async () => {
    const { listAccounts } = await import('@/lib/db/admin/accounts')
    await expect(listAccounts(await signInAs('coach'))).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
    await expect(listAccounts(anonDb())).rejects.toSatisfy((e) => isDbError(e, 'NOT_AUTHENTICATED'))
  })

  it('admin_lists_accounts_with_capabilities', async () => {
    const { listAccounts } = await import('@/lib/db/admin/accounts')
    const accounts = await listAccounts(await signInAs('admin'))
    const a = accounts.find((x) => x.email === 'admin@local.test')
    expect(a?.capabilities).toContain('admin')
    expect(accounts.find((x) => x.email === 'player@local.test')?.capabilities).toEqual([])
  })

  it('admin_invite_and_delete_account', async () => {
    const { inviteUser, deleteAccount, listAccounts } = await import('@/lib/db/admin/accounts')
    const admin = await signInAs('admin')
    const email = `t6-invite-${Date.now()}@local.test`
    await inviteUser(admin, email)
    const created = (await listAccounts(admin)).find((x) => x.email === email)
    expect(created).toBeTruthy()
    const id = created!.id

    await grantRole(admin, id, 'scorer')
    await grantRole(admin, id, 'shop')
    const { data: adminUser } = await admin.auth.getUser()

    await deleteAccount(admin, id)
    expect((await listAccounts(admin)).find((x) => x.id === id)).toBeUndefined()
    expect((await listRoles(admin)).filter((r) => r.user_id === id)).toEqual([])

    const events = await listAuditEvents(admin, { table_name: 'user_roles', actor: adminUser.user!.id })
    const dels = events.filter((e) => e.action === 'DELETE' && (e.old_values as { user_id?: string } | null)?.user_id === id)
    expect(dels.length).toBe(2)
    expect(dels.every((e) => e.actor_user_id === adminUser.user!.id)).toBe(true)
  })

  it('delete_self_forbidden', async () => {
    const { deleteAccount } = await import('@/lib/db/admin/accounts')
    const admin = await signInAs('admin')
    const { data } = await admin.auth.getUser()
    await expect(deleteAccount(admin, data.user!.id)).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
  })

  it('delete_account_with_admin_capability', async () => {
    const { deleteAccount, listAccounts } = await import('@/lib/db/admin/accounts')
    const email = `t6-adm-${Date.now()}@local.test`
    const { data: u, error } = await serviceDb().auth.admin.createUser({ email, password: 'Password123!', email_confirm: true })
    if (error) throw error
    const admin = await signInAs('admin')
    await grantRole(admin, u.user.id, 'admin')
    await deleteAccount(admin, u.user.id)
    expect((await listAccounts(admin)).find((x) => x.id === u.user.id)).toBeUndefined()
  })

  it('invite_validation_and_duplicates', async () => {
    const { inviteUser, deleteAccount } = await import('@/lib/db/admin/accounts')
    const admin = await signInAs('admin')
    await expect(inviteUser(admin, 'not-an-email')).rejects.toSatisfy((e) => isDbError(e, 'INVALID_INPUT'))
    await expect(inviteUser(admin, '  ')).rejects.toSatisfy((e) => isDbError(e, 'INVALID_INPUT'))
    await expect(inviteUser(admin, 'player@local.test')).rejects.toSatisfy((e) => isDbError(e, 'INVALID_INPUT'))
    await expect(deleteAccount(admin, '00000000-0000-4000-8000-0000000000ff')).rejects.toSatisfy((e) => isDbError(e, 'NOT_FOUND'))
  })

  it('invite_requires_site_url', async () => {
    const { inviteUser } = await import('@/lib/db/admin/accounts')
    const admin = await signInAs('admin')
    const saved = process.env.NEXT_PUBLIC_SITE_URL
    process.env.NEXT_PUBLIC_SITE_URL = ''
    try {
      await expect(inviteUser(admin, `t6-site-${Date.now()}@local.test`)).rejects.toThrow(/NEXT_PUBLIC_SITE_URL/)
    } finally {
      process.env.NEXT_PUBLIC_SITE_URL = saved
    }
  })
})
