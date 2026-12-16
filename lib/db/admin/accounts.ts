import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { createAdminDb } from '@/lib/supabase/admin'
import { DbError, toDbError, unwrap } from '../errors'
import { PAGE_SIZE } from '../paging'
import { listRoles, prepareMyErasure, revokeRole } from '../people'
import { getSession, requireCapability } from '../session'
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

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

type AuthLike = { status?: number; code?: string; message?: string }

function authError(e: AuthLike): DbError {
  const msg = e.message ?? ''
  if (e.status === 404 || e.code === 'user_not_found') return new DbError('NOT_FOUND', msg)
  if (e.status === 422 || e.status === 400 || e.code === 'email_exists' || e.code === 'user_already_exists'
    || /already (been )?registered|already exists/i.test(msg)) {
    return new DbError('INVALID_INPUT', msg || 'The auth service rejected the request.')
  }
  return toDbError(e)
}

/** Admin only. Sends an invite; the invitee sets a password. No role/player linking happens here. */
export async function inviteUser(userDb: Db, email: string): Promise<void> {
  await requireAdmin(userDb)
  const address = email.trim()
  if (!EMAIL_RE.test(address) || address.length > 254) throw new DbError('INVALID_INPUT', 'Enter a valid email address.')
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? '').trim().replace(/\/$/, '')
  if (!site) throw new Error('NEXT_PUBLIC_SITE_URL is not configured; cannot build the invite redirect URL.')
  const { error } = await createAdminDb().auth.admin.inviteUserByEmail(address, {
    redirectTo: `${site}/auth/confirm?next=/reset-password`,
  })
  if (error) throw authError(error)
}

/**
 * Admin only. Refuses self-deletion. Revokes each of the target's capabilities with the CALLER's session first
 * (audited with the admin as actor; LAST_ADMIN protects the final admin), then deletes via the service role.
 * If the final delete fails the roles stay revoked; retrying is safe (no roles left to revoke).
 */
export async function deleteAccount(userDb: Db, userId: string): Promise<void> {
  const session = await requireAdmin(userDb)
  if (session.userId === userId) throw new DbError('FORBIDDEN')

  const roles: { role: Capability }[] = []
  for (let page = 0; ; page++) {
    const rows = await listRoles(userDb, { page })
    roles.push(...rows.filter((r) => r.user_id === userId))
    if (rows.length < PAGE_SIZE) break
  }
  for (const { role } of roles) await revokeRole(userDb, userId, role)

  const { error } = await createAdminDb().auth.admin.deleteUser(userId)
  if (error) {
    const e = authError(error)
    throw new DbError(e.code, `${roles.length ? 'roles revoked; ' : ''}account deletion failed${e.detail ? `: ${e.detail}` : ''}`)
  }
}

/**
 * Removes the payment-proof files (private `payment-proofs` bucket) of the erased member's orders and clears the
 * order's proof columns; the order itself stays as a financial record. Runs before the auth user is deleted, while
 * `orders.user_id` still identifies them.
 */
async function removePaymentProofs(admin: ReturnType<typeof createAdminDb>, userId: string, playerId: string | null): Promise<void> {
  let q = admin.from('orders').select('id, proof_path').not('proof_path', 'is', null)
  q = playerId ? q.or(`user_id.eq.${userId},player_id.eq.${playerId}`) : q.eq('user_id', userId)
  const rows = unwrap(await q.limit(1000))
  const paths = rows.flatMap((r) => (r.proof_path ? [r.proof_path] : []))
  if (paths.length === 0) return
  const { error } = await admin.storage.from('payment-proofs').remove(paths)
  if (error) throw toDbError(error)
  unwrap(await admin.from('orders')
    .update({ proof_path: null, proof_content_type: null, proof_uploaded_at: null })
    .in('id', rows.map((r) => r.id)))
}

/**
 * POPIA erasure of the caller's own account (P4-2). The password is re-checked on a throwaway client. Then, in order:
 * prepare_my_erasure as the member (private details cleared, profile archived, consents withdrawn; LAST_ADMIN
 * refused), the auth user deleted with the service role (notifications, preferences, roles, guardian links and claims
 * cascade), and the audit log pseudonymised for the user, their player and their email. Match records keep the
 * player's name; orders are kept as financial records (their proof-of-payment files are removed).
 */
export async function eraseOwnAccount(userDb: Db, password: string): Promise<void> {
  const session = await getSession(userDb)
  if (!session.userId || !session.email) throw new DbError('NOT_AUTHENTICATED')
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anon) throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY')
  const check = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: signedIn, error: pwError } = await check.auth.signInWithPassword({ email: session.email, password })
  if (pwError || signedIn.user?.id !== session.userId) throw new DbError('FORBIDDEN', 'That password is not correct.')
  await check.auth.signOut({ scope: 'local' })

  const subject = await prepareMyErasure(userDb)
  const admin = createAdminDb()
  await removePaymentProofs(admin, session.userId, subject.player_id)
  const { error } = await admin.auth.admin.deleteUser(session.userId)
  if (error) throw authError(error)
  // The generated Args mark every parameter non-null; SQL NULL is what a member without a player needs.
  const nullable = (v: string | null) => v as string
  unwrap(await admin.rpc('erase_audit_subject', {
    user_id: subject.user_id, player_id: nullable(subject.player_id), subject_email: nullable(subject.email),
  }))
}
