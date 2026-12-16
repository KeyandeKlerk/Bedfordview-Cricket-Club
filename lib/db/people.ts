import type { Database } from '@/lib/database.types'
import type { Json } from '@/lib/database.types'
import type { ConsentKind } from '@/lib/privacy'
import { DbError, toDbError, unwrap, unwrapCount } from './errors'
import { allPages, firstRow, pageRange, type PageOpts } from './paging'
import type { Capability, Db } from './types'

type Tables = Database['public']['Tables']
export type Player = Tables['players']['Row']
export type PlayerPrivate = Tables['player_private']['Row']
export type PlayerClaim = Tables['player_claims']['Row']
export type UserRole = Tables['user_roles']['Row']
export type SquadPlayer = Database['public']['Views']['public_players']['Row']
export type PlayerStatus = 'active' | 'pending' | 'archived'

// user_id is deliberately not writable here: it changes only via claims / create_my_player.
export type PlayerInput = Pick<Tables['players']['Insert'],
  'first_name' | 'last_name' | 'is_junior' | 'batting_style' | 'bowling_style' | 'playing_role' | 'jersey_number' | 'is_active'>
export type PlayerPatch = Partial<PlayerInput> & { archived_at?: string | null }
export type PlayerPrivatePatch = Partial<Omit<PlayerPrivate, 'player_id'>>

const PLAYER_COLUMNS =
  'id, user_id, first_name, last_name, is_junior, is_active, archived_at, batting_style, bowling_style, playing_role, jersey_number, awaiting_consent, created_at, updated_at'

// ── squad / admin lists ─────────────────────────────────────────────────────

export async function listSquad(db: Db, opts?: PageOpts): Promise<SquadPlayer[]> {
  const [a, b] = pageRange(opts)
  return unwrap(await db.from('public_players').select('*').order('display_name').range(a, b))
}

/** One public player (null when archived, inactive or a hidden junior). */
export async function getSquadPlayer(db: Db, id: string): Promise<SquadPlayer | null> {
  return unwrap(await db.from('public_players').select('*').eq('id', id).maybeSingle())
}

export async function listPlayersAdmin(db: Db, opts?: PageOpts & { status?: PlayerStatus }): Promise<Player[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('players').select(PLAYER_COLUMNS)
  if (opts?.status === 'active') q = q.eq('is_active', true).is('archived_at', null)
  else if (opts?.status === 'pending') q = q.eq('is_active', false).is('archived_at', null)
  else if (opts?.status === 'archived') q = q.not('archived_at', 'is', null)
  return unwrap(await q.order('last_name').order('first_name').order('id').range(a, b)) as unknown as Player[]
}

/** Players who have a guardian to answer for them (not who: a coach may not be allowed to read the link). */
export async function listGuardedPlayerIds(db: Db): Promise<string[]> {
  return allPages(async (page) => {
    const [a, b] = pageRange({ page })
    return unwrap(await db.rpc('list_guarded_players').range(a, b))
  })
}

/** Players this coach may change (their own teams', and those in no squad); everyone when the club does not limit coaches. */
export async function listEditablePlayerIds(db: Db): Promise<string[]> {
  return allPages(async (page) => {
    const [a, b] = pageRange({ page })
    return unwrap(await db.rpc('my_editable_players').range(a, b))
  })
}

/** Count of players awaiting activation (a count query, so it is exact beyond one page). */
export async function countPendingPlayers(db: Db): Promise<number> {
  return unwrapCount(await db.from('players').select('id', { count: 'exact', head: true }).eq('is_active', false).is('archived_at', null))
}

/** Players by id (any page size; used to label claims etc.). RLS decides which rows come back. */
export async function listPlayersByIds(db: Db, ids: string[]): Promise<Player[]> {
  const out: Player[] = []
  const unique = [...new Set(ids)]
  for (let i = 0; i < unique.length; i += 100) {
    out.push(...(unwrap(await db.from('players').select(PLAYER_COLUMNS).in('id', unique.slice(i, i + 100)).range(0, 99)) as unknown as Player[]))
  }
  return out
}

export async function createPlayer(db: Db, input: PlayerInput): Promise<Player> {
  return unwrap(await db.from('players').insert(input).select(PLAYER_COLUMNS).single()) as unknown as Player
}

export async function updatePlayer(db: Db, id: string, patch: PlayerPatch): Promise<Player> {
  return firstRow(unwrap(await db.from('players').update(patch).eq('id', id).select(PLAYER_COLUMNS))) as unknown as Player
}

export function setPlayerActive(db: Db, id: string, active: boolean): Promise<Player> {
  return updatePlayer(db, id, { is_active: active })
}

export function archivePlayer(db: Db, id: string): Promise<Player> {
  return updatePlayer(db, id, { archived_at: new Date().toISOString(), is_active: false })
}

// ── private details ─────────────────────────────────────────────────────────

export async function getPlayerPrivate(db: Db, playerId: string): Promise<PlayerPrivate | null> {
  return unwrap(await db.from('player_private').select('*').eq('player_id', playerId).maybeSingle())
}

/** Private details for several players in one query (RLS returns only the rows the caller may read). */
export async function listPlayerPrivate(db: Db, playerIds: string[]): Promise<PlayerPrivate[]> {
  if (playerIds.length === 0) return []
  return unwrap(await db.from('player_private').select('*').in('player_id', playerIds))
}

export async function updatePlayerPrivate(db: Db, playerId: string, patch: PlayerPrivatePatch): Promise<void> {
  unwrap(await db.rpc('update_my_player_private', { player_id: playerId, patch: patch as Json }))
}

/** Admin: set or clear a player's date of birth. RLS refuses anyone else (no row comes back: NOT_FOUND). */
export async function setPlayerDateOfBirth(db: Db, playerId: string, dateOfBirth: string | null): Promise<void> {
  unwrap(await db.from('player_private').update({ date_of_birth: dateOfBirth }).eq('player_id', playerId).select('player_id').single())
}

/** The caller's own linked player (null when none). Includes an inactive (awaiting approval) player. */
export async function getMyPlayer(db: Db, userId: string): Promise<Player | null> {
  return unwrap(await db.from('players').select(PLAYER_COLUMNS).eq('user_id', userId).maybeSingle()) as unknown as Player | null
}

/** True when the user has a pending claim on a player profile (RLS limits non-admins to their own claims). */
export async function hasPendingClaim(db: Db, userId: string): Promise<boolean> {
  const rows = unwrap(await db.from('player_claims').select('id').eq('user_id', userId).eq('status', 'pending').limit(1))
  return rows.length > 0
}

// ── self-service ────────────────────────────────────────────────────────────

export async function createMyPlayer(
  db: Db,
  input: { first_name: string; last_name: string; date_of_birth: string; phone?: string },
): Promise<string> {
  return unwrap(await db.rpc('create_my_player', input))
}

export async function addDependant(
  db: Db,
  input: { first_name: string; last_name: string; date_of_birth: string; relationship: 'parent' | 'guardian' | 'other' },
): Promise<string> {
  return unwrap(await db.rpc('add_dependant', input))
}

// ── learner import and guardian invitations (roadmap 3.3) ───────────────────

export type LearnerInput = { first_name: string; last_name: string; date_of_birth: string; team_id: string | null; guardian_email: string | null }
export type ImportResult = { added: number; matched: number; squads: number; invited: number; emailed: number }

/** Admin only; adds everyone or no one. The season may be null when no row has a team. `invited` = new invitations, `emailed` = addresses an email went to. */
export async function importLearners(db: Db, seasonId: string | null, learners: LearnerInput[]): Promise<ImportResult> {
  return unwrap(await db.rpc('import_learners', { season_id: seasonId as string, learners })) as unknown as ImportResult
}

export type GuardianInvite = {
  player_id: string; first_name: string; last_name: string; teams: string[]; email: string | null
  status: 'no_email' | 'invited' | 'declined'; emailed_at: string | null; waiting: boolean
}
/** Admin only: juniors whose guardian has not agreed yet. */
export async function listGuardianInvites(db: Db): Promise<GuardianInvite[]> {
  return allPages(async (page) => {
    const [a, b] = pageRange({ page })
    return unwrap(await db.rpc('list_guardian_invites').range(a, b)) as unknown as GuardianInvite[]
  })
}
/** Invites, corrects the address or sends again; false when no email went out (email is off). */
export async function inviteGuardian(db: Db, playerId: string, email: string): Promise<boolean> {
  return unwrap(await db.rpc('invite_guardian', { player_id: playerId, email }))
}
/** Emails everyone outstanding not emailed in the last 24 hours; returns how many emails went out. */
export async function remindGuardians(db: Db): Promise<number> {
  return unwrap(await db.rpc('remind_guardians'))
}

export type MyGuardianInvite = { player_id: string; first_name: string; last_initial: string; waiting: boolean }
/** Children the caller was asked to confirm, by their confirmed email address. */
export async function listMyGuardianInvites(db: Db): Promise<MyGuardianInvite[]> {
  return unwrap(await db.rpc('my_guardian_invites')) as unknown as MyGuardianInvite[]
}
export async function acceptGuardianInvite(db: Db, playerId: string, relationship: 'parent' | 'guardian' | 'other', version: string): Promise<void> {
  const { error } = await db.rpc('accept_guardian_invite', { player_id: playerId, relationship, version })
  if (error) throw toDbError(error)
}
export async function declineGuardianInvite(db: Db, playerId: string): Promise<void> {
  const { error } = await db.rpc('decline_guardian_invite', { player_id: playerId })
  if (error) throw toDbError(error)
}

export type Dependant = Player & { relationship: string }

export async function listMyDependants(db: Db): Promise<Dependant[]> {
  const { data: { user }, error } = await db.auth.getUser()
  if (error || !user) throw toDbError(error ?? new DbError('NOT_AUTHENTICATED'))
  const links = unwrap(await db.from('player_guardians').select('player_id, relationship').eq('guardian_user_id', user.id).limit(100))
  if (links.length === 0) return []
  const players = unwrap(await db.from('players').select(PLAYER_COLUMNS).in('id', links.map((l) => l.player_id))) as unknown as Player[]
  const rel = new Map(links.map((l) => [l.player_id, l.relationship]))
  return players
    .map((p) => ({ ...p, relationship: rel.get(p.id) ?? 'other' }))
    .sort((x, y) => x.first_name.localeCompare(y.first_name))
}

// ── claims ──────────────────────────────────────────────────────────────────

export async function submitClaim(db: Db, playerId: string, note?: string): Promise<string> {
  return unwrap(await db.rpc('submit_claim', { player_id: playerId, note: note ?? '' }))
}

export async function cancelClaim(db: Db, id: string): Promise<void> {
  unwrap(await db.rpc('cancel_claim', { claim_id: id }))
}

/** Admin: every claim (RLS limits non-admins to their own). */
export async function listClaims(db: Db, opts?: PageOpts & { status?: string; userId?: string }): Promise<PlayerClaim[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('player_claims').select('*')
  if (opts?.userId) q = q.eq('user_id', opts.userId)
  if (opts?.status) q = q.eq('status', opts.status)
  return unwrap(await q.order('created_at', { ascending: false }).order('id').range(a, b))
}

export async function reviewClaim(db: Db, id: string, approve: boolean, note?: string): Promise<void> {
  unwrap(await db.rpc('review_claim', { claim_id: id, approve, note: note ?? '' }))
}

export async function inviteDependantClaim(db: Db, playerId: string, email: string): Promise<void> {
  unwrap(await db.rpc('invite_dependant_claim', { player_id: playerId, invitee_email: email }))
}

// ── consent ─────────────────────────────────────────────────────────────────

export type { ConsentKind }
export type Consent = Tables['consents']['Row']

/** Consents about these players (RLS: own, dependants', or ones the caller gave). */
export async function listConsents(db: Db, playerIds: string[]): Promise<Consent[]> {
  if (playerIds.length === 0) return []
  return unwrap(await db.from('consents').select('*').in('subject_player_id', playerIds).order('given_at', { ascending: false }).range(0, 999))
}

export async function giveConsent(db: Db, playerId: string, kind: ConsentKind, version: string): Promise<void> {
  unwrap(await db.rpc('give_consent', { player_id: playerId, kind, version }))
}

export async function withdrawConsent(db: Db, id: string): Promise<void> {
  unwrap(await db.rpc('withdraw_consent', { consent_id: id }))
}

// ── POPIA: access and erasure ───────────────────────────────────────────────

/** Everything the club holds about the caller and their dependants (rate limited). */
export async function exportMyData(db: Db): Promise<Record<string, unknown>> {
  return unwrap(await db.rpc('export_my_data')) as Record<string, unknown>
}

/** Erasure step 1 (as the member): clears/archives the own profile, withdraws consents given. */
export async function prepareMyErasure(db: Db): Promise<{ user_id: string; player_id: string | null; email: string | null }> {
  return unwrap(await db.rpc('prepare_my_erasure')) as { user_id: string; player_id: string | null; email: string | null }
}

// ── roles ───────────────────────────────────────────────────────────────────

export async function listRoles(db: Db, opts?: PageOpts): Promise<UserRole[]> {
  const [a, b] = pageRange(opts)
  return unwrap(await db.from('user_roles').select('*').order('granted_at', { ascending: false }).order('user_id').order('role').range(a, b))
}

export async function grantRole(db: Db, userId: string, role: Capability): Promise<void> {
  unwrap(await db.rpc('grant_role', { user_id: userId, role }))
}

export async function revokeRole(db: Db, userId: string, role: Capability): Promise<void> {
  unwrap(await db.rpc('revoke_role', { user_id: userId, role }))
}
