import 'server-only'
import { createAdminDb } from '@/lib/supabase/admin'
import { DbError, toDbError, unwrap } from '../errors'
import { revokeRole } from '../people'
import { requireCapability } from '../session'
import type { Capability, Db } from '../types'

export type Account = {
  id: string
  email: string | null
  createdAt: string
  lastSignInAt: string | null
  confirmed: boolean
  capabilities: Capability[]
}

const PER_PAGE = 200

async function requireAdmin(userDb: Db) {
  return requireCapability(userDb, 'admin')
}

/** Admin only. Service-role auth listing (paginated to exhaustion) joined with user_roles. */
export async function listAccounts(userDb: Db): Promise<Account[]> {
  await requireAdmin(userDb)
  const admin = createAdminDb()

  const users: { id: string; email?: string; created_at: string; last_sign_in_at?: string; email_confirmed_at?: string; confirmed_at?: string }[] = []
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PER_PAGE })
    if (error) throw toDbError(error)
    users.push(...data.users)
    if (data.users.length < PER_PAGE) break
  }

  const caps = new Map<string, Capability[]>()
  for (let from = 0; ; from += 1000) {
    const rows = unwrap(await admin.from('user_roles').select('user_id, role').order('user_id').order('role').range(from, from + 999))
    for (const r of rows) caps.set(r.user_id, [...(caps.get(r.user_id) ?? []), r.role])
    if (rows.length < 1000) break
  }

  return users
    .map((u) => ({
      id: u.id,
      email: u.email ?? null,
      createdAt: u.created_at,
      lastSignInAt: u.last_sign_in_at ?? null,
      confirmed: Boolean(u.email_confirmed_at ?? u.confirmed_at),
      capabilities: caps.get(u.id) ?? [],
    }))
    .sort((a, b) => (a.email ?? '').localeCompare(b.email ?? ''))
}

/** Admin only. Sends an invite; the invitee sets a password. No role/player linking happens here. */
export async function inviteUser(userDb: Db, email: string): Promise<void> {
  await requireAdmin(userDb)
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/$/, '')
  const { error } = await createAdminDb().auth.admin.inviteUserByEmail(email, {
    redirectTo: `${site}/auth/confirm?next=/reset-password`,
  })
  if (error) throw toDbError(error)
}

/**
 * Admin only. Refuses self-deletion. Revokes each of the target's capabilities with the CALLER's session first
 * (audited with the admin as actor; LAST_ADMIN protects the final admin), then deletes via the service role.
 */
export async function deleteAccount(userDb: Db, userId: string): Promise<void> {
  const session = await requireAdmin(userDb)
  if (session.userId === userId) throw new DbError('FORBIDDEN')

  const admin = createAdminDb()
  const roles = unwrap(await admin.from('user_roles').select('role').eq('user_id', userId))
  for (const { role } of roles) await revokeRole(userDb, userId, role)

  const { error } = await admin.auth.admin.deleteUser(userId)
  if (error) throw toDbError(error)
}
