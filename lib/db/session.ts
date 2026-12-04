import { DbError, toDbError } from './errors'
import type { Capability, Db } from './types'

export type Session = {
  userId: string | null
  email: string | null
  capabilities: Capability[]
  /** Raw user_roles rows: unlike capabilities, still lists admin/shop before the MFA code (for the Admin link). */
  roles: Capability[]
  playerId: string | null
  dependantIds: string[]
}

const EMPTY: Session = { userId: null, email: null, capabilities: [], roles: [], playerId: null, dependantIds: [] }

export async function getSession(db: Db): Promise<Session> {
  // One auth call: getUser() verifies the token with the auth server (never trust the cookie) and, with no
  // stored session, returns AuthSessionMissingError locally without a network round trip.
  const { data: userData, error: userError } = await db.auth.getUser()
  const user = userData?.user
  if (userError || !user) return { ...EMPTY }

  const [caps, roles, player, deps] = await Promise.all([
    db.rpc('my_capabilities'),
    db.from('user_roles').select('role').eq('user_id', user.id),
    db.from('players').select('id').eq('user_id', user.id).maybeSingle(),
    db.from('player_guardians').select('player_id').eq('guardian_user_id', user.id),
  ])
  if (caps.error) throw toDbError(caps.error)
  if (roles.error) throw toDbError(roles.error)
  if (player.error) throw toDbError(player.error)
  if (deps.error) throw toDbError(deps.error)

  return {
    userId: user.id,
    email: user.email ?? null,
    capabilities: caps.data ?? [],
    roles: (roles.data ?? []).map((r) => r.role),
    playerId: player.data?.id ?? null,
    dependantIds: (deps.data ?? []).map((r) => r.player_id),
  }
}

export function hasCapability(s: Session, c: Capability): boolean {
  return s.capabilities.includes('admin') || s.capabilities.includes(c)
}

export async function requireCapability(db: Db, c: Capability): Promise<Session> {
  const s = await getSession(db)
  if (!s.userId) throw new DbError('NOT_AUTHENTICATED')
  if (!hasCapability(s, c)) throw new DbError('FORBIDDEN')
  return s
}

/**
 * The caller's raw `user_roles` rows. Unlike `my_capabilities()` this still lists admin/shop at aal1
 * when `require_admin_mfa` is on, so it is what the MFA enrolment screen must gate on.
 */
export async function listMyRoles(db: Db): Promise<Capability[]> {
  const { data: { user }, error } = await db.auth.getUser()
  if (error || !user) throw new DbError('NOT_AUTHENTICATED')
  const { data, error: rolesError } = await db.from('user_roles').select('role').eq('user_id', user.id)
  if (rolesError) throw toDbError(rolesError)
  return (data ?? []).map((r) => r.role)
}
