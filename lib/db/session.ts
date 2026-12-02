import { DbError, toDbError } from './errors'
import type { Capability, Db } from './types'

export type Session = {
  userId: string | null
  email: string | null
  capabilities: Capability[]
  playerId: string | null
  dependantIds: string[]
}

const EMPTY: Session = { userId: null, email: null, capabilities: [], playerId: null, dependantIds: [] }

export async function getSession(db: Db): Promise<Session> {
  const { data: { session } } = await db.auth.getSession()
  if (!session) return { ...EMPTY }
  // Verify the token with the auth server rather than trusting the cookie.
  const { data: userData, error: userError } = await db.auth.getUser()
  const user = userData.user
  if (userError || !user) return { ...EMPTY }

  const [caps, player, deps] = await Promise.all([
    db.rpc('my_capabilities'),
    db.from('players').select('id').eq('user_id', user.id).maybeSingle(),
    db.from('player_guardians').select('player_id').eq('guardian_user_id', user.id),
  ])
  if (caps.error) throw toDbError(caps.error)
  if (player.error) throw toDbError(player.error)
  if (deps.error) throw toDbError(deps.error)

  return {
    userId: user.id,
    email: user.email ?? null,
    capabilities: caps.data ?? [],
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
