import type { Database } from '@/lib/database.types'
import type { Json } from '@/lib/database.types'
import { DbError, unwrap } from './errors'
import { firstRow, pageRange, type PageOpts } from './paging'
import type { Db } from './types'

type Tables = Database['public']['Tables']
type Views = Database['public']['Views']
export type AvailabilityWindow = Tables['availability_windows']['Row']
export type PlayerAvailability = Tables['player_availability']['Row']
export type AvailabilityStatus = 'available' | 'unavailable' | 'tentative'
export type SelectionRow = Tables['selections']['Row']
/** Public columns always; the remaining selection columns are present only when the caller may read the row (coach, or own/dependant). */
export type SelectionEntry = Partial<SelectionRow> & { match_id: string; player_id: string; status: string; position: number | null; role: string }
export type MatchAvailability = Views['match_availability']['Row']
export type Reliability = Views['player_reliability']['Row']
export type MembershipStatus = Views['player_membership_status']['Row']

export type WindowInput = Pick<Tables['availability_windows']['Insert'], 'season_id' | 'title' | 'starts_on' | 'ends_on' | 'deadline' | 'team_ids'>
export type WindowPatch = Partial<Omit<WindowInput, 'season_id' | 'team_ids'>>
export type SelectionPick = { player_id: string; position?: number | null; role?: 'player' | 'reserve' | '12th_man'; override_reason?: string | null }

const WINDOW_COLUMNS = 'id, season_id, title, starts_on, ends_on, deadline, team_ids, created_by, created_at, updated_at'
const SELECTION_COLUMNS =
  'match_id, player_id, status, position, role, override_reason, announced_at, confirmed_at, confirmed_by, ' +
  'withdrawn_at, withdrawn_reason, withdrawal_kind, withdrawn_by, selected_by, created_at, updated_at'
const RESPONSES_PAGE = 1000 // per-window list: one whole-window row per player plus one per player per linked match

// ── windows ─────────────────────────────────────────────────────────────────

export async function listWindows(db: Db, opts?: PageOpts): Promise<AvailabilityWindow[]> {
  const [a, b] = pageRange(opts)
  return unwrap(await db.from('availability_windows').select(WINDOW_COLUMNS).order('deadline', { ascending: false }).order('id').range(a, b)) as unknown as AvailabilityWindow[]
}

export async function getWindow(db: Db, id: string): Promise<AvailabilityWindow | null> {
  return unwrap(await db.from('availability_windows').select(WINDOW_COLUMNS).eq('id', id).maybeSingle()) as unknown as AvailabilityWindow | null
}

export type WindowMatch = {
  id: string
  match_date: string
  team: { id: string; name: string; category: string }
  competition: { name: string } | null
  opponent: { canonical_name: string } | null
}

/** Matches attached to an availability window (a weekend has a handful). */
export async function listWindowMatches(db: Db, windowId: string): Promise<WindowMatch[]> {
  return unwrap(
    await db.from('matches').select('id, match_date, team:teams(id, name, category), competition:competitions(name), opponent:opponents(canonical_name)')
      .eq('availability_window_id', windowId).order('match_date').order('id').range(0, 49),
  ) as unknown as WindowMatch[]
}

export async function createWindow(db: Db, input: WindowInput): Promise<AvailabilityWindow> {
  return unwrap(await db.from('availability_windows').insert(input).select(WINDOW_COLUMNS).single()) as unknown as AvailabilityWindow
}

export async function updateWindow(db: Db, id: string, patch: WindowPatch): Promise<AvailabilityWindow> {
  return firstRow(unwrap(await db.from('availability_windows').update(patch).eq('id', id).select(WINDOW_COLUMNS))) as unknown as AvailabilityWindow
}

/** Admin only (RLS); matches linked to the window are unlinked by the FK (`on delete set null`). */
export async function deleteWindow(db: Db, id: string): Promise<void> {
  firstRow(unwrap(await db.from('availability_windows').delete().eq('id', id).select('id')))
}

/** Upcoming matches not yet attached to any window (candidates to link). */
export async function listUnlinkedUpcomingMatches(db: Db): Promise<WindowMatch[]> {
  return unwrap(
    await db.from('matches').select('id, match_date, team:teams(id, name, category), competition:competitions(name), opponent:opponents(canonical_name)')
      .is('availability_window_id', null).eq('status', 'upcoming').order('match_date').order('id').range(0, 99),
  ) as unknown as WindowMatch[]
}

/** Points the given upcoming matches at a window (or detaches them with `null`). */
export async function setMatchesWindow(db: Db, matchIds: string[], windowId: string | null): Promise<void> {
  if (matchIds.length === 0) return
  const rows = unwrap(await db.from('matches').update({ availability_window_id: windowId }).in('id', matchIds).select('id'))
  if (rows.length !== matchIds.length) throw new DbError('FORBIDDEN') // some matches are not upcoming / RLS filtered them
}

// ── responses ───────────────────────────────────────────────────────────────

/**
 * Coach/admin: every response row for the window (RLS limits others to own + dependants). `match_id` null = a
 * whole-window answer (covers every linked match); set = the answer for that match, which wins for it.
 */
export async function getWindowResponses(db: Db, windowId: string): Promise<PlayerAvailability[]> {
  return unwrap(await db.from('player_availability').select('*').eq('window_id', windowId).order('submitted_at').order('player_id').range(0, RESPONSES_PAGE - 1))
}

/** The caller's own and dependants' responses for the window. Staff can read everyone's: pass `playerIds` to get only these. */
export async function getMyAvailability(db: Db, windowId: string, playerIds?: string[]): Promise<PlayerAvailability[]> {
  let q = db.from('player_availability').select('*').eq('window_id', windowId)
  if (playerIds) q = q.in('player_id', playerIds)
  return unwrap(await q.order('player_id').range(0, 99))
}

/** Answer for the whole window (every match linked to it); clears the player's per-match answers in the window. */
export async function submitAvailability(db: Db, windowId: string, playerId: string, status: AvailabilityStatus, note?: string): Promise<void> {
  unwrap(await db.rpc('submit_availability', { window_id: windowId, player_id: playerId, status, note: note ?? '' }))
}

/** Answer for one match linked to the window (guardians act for dependants; `DEADLINE_PASSED` after the window's deadline). */
export async function submitMatchAvailability(db: Db, windowId: string, playerId: string, matchId: string, status: AvailabilityStatus, note?: string): Promise<void> {
  unwrap(await db.rpc('submit_match_availability', { window_id: windowId, player_id: playerId, match_id: matchId, status, note: note ?? '' }))
}

/** Effective answer per player for one match (their answer for it, else their whole-window answer). Coach/admin see all; others own + dependants. */
export async function getMatchAvailability(db: Db, matchId: string): Promise<MatchAvailability[]> {
  return unwrap(await db.from('match_availability').select('*').eq('match_id', matchId).order('player_id').range(0, RESPONSES_PAGE - 1))
}

// ── selection ───────────────────────────────────────────────────────────────

/**
 * Coach: every pick (announced or not). Anyone else: announced picks via `public_selections`, with the caller's
 * own / dependants' full rows merged over them. Anon never touches `selections` (no privilege).
 */
export async function getSelection(db: Db, matchId: string): Promise<SelectionEntry[]> {
  const pub = unwrap(await db.from('public_selections').select('*').eq('match_id', matchId).not('player_id', 'is', null)
    .order('position').order('player_id').range(0, 99)) as unknown as SelectionEntry[]
  const { data: { session } } = await db.auth.getSession()
  const merged = new Map<string, SelectionEntry>(pub.map((p) => [p.player_id, p]))
  if (session) {
    const own = unwrap(await db.from('selections').select(SELECTION_COLUMNS).eq('match_id', matchId).order('position').order('player_id').range(0, 99)) as unknown as SelectionRow[]
    for (const r of own) merged.set(r.player_id, { ...merged.get(r.player_id), ...r })
  }
  return [...merged.values()].sort((x, y) => (x.position ?? 99) - (y.position ?? 99) || x.player_id.localeCompare(y.player_id))
}

/** Replaces the match's pick list; returns the number of picks. */
export async function saveSelection(db: Db, matchId: string, picks: SelectionPick[]): Promise<number> {
  return unwrap(await db.rpc('save_selection', { match_id: matchId, picks: picks as unknown as Json }))
}

/** Announces not-yet-announced picks; returns how many were newly announced. */
export async function announceSelection(db: Db, matchId: string): Promise<number> {
  return unwrap(await db.rpc('announce_selection', { match_id: matchId }))
}

/** Announced selections of these players (own player and dependants), for "My club". RLS limits members to their own. */
export type MySelectionRow = { match_id: string; player_id: string; announced_at: string | null; confirmed_at: string | null; withdrawn_at: string | null }

export async function listMySelections(db: Db, playerIds: string[]): Promise<MySelectionRow[]> {
  if (!playerIds.length) return []
  return unwrap(
    await db.from('selections').select('match_id, player_id, announced_at, confirmed_at, withdrawn_at')
      .in('player_id', playerIds).not('announced_at', 'is', null).order('match_id').range(0, 199),
  ) as unknown as MySelectionRow[]
}

export async function confirmSelection(db: Db, matchId: string, playerId: string): Promise<void> {
  unwrap(await db.rpc('confirm_selection', { match_id: matchId, player_id: playerId }))
}

export async function withdrawSelection(db: Db, matchId: string, playerId: string, reason: string): Promise<void> {
  unwrap(await db.rpc('withdraw_selection', { match_id: matchId, player_id: playerId, reason }))
}

// ── reliability / membership ────────────────────────────────────────────────

export async function reliability(db: Db, opts?: PageOpts & { seasonId?: string }): Promise<Reliability[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('player_reliability').select('*')
  if (opts?.seasonId) q = q.eq('season_id', opts.seasonId)
  return unwrap(await q.order('player_name').order('player_id').range(a, b))
}

export async function membershipStatus(db: Db, playerIds: string[]): Promise<MembershipStatus[]> {
  if (playerIds.length === 0) return []
  return unwrap(await db.from('player_membership_status').select('*').in('player_id', playerIds).order('player_id').range(0, Math.max(99, playerIds.length - 1)))
}

export type AnnouncedXiEntry = { player_id: string | null; name: string | null; role: string; position: number | null; status: string }

/**
 * The announced picks for a match with public display names, for anyone (anon included): `public_selections` +
 * `public_players`, so junior display rules apply: a hidden junior has no id and is "Junior player", as on scorecards.
 * A name is null when the public view no longer lists the player.
 * Withdrawn picks are left out.
 */
export async function getAnnouncedXi(db: Db, matchId: string): Promise<AnnouncedXiEntry[]> {
  const picks = unwrap(await db.from('public_selections').select('match_id, player_id, status, position, role')
    .eq('match_id', matchId).order('position').order('player_id').range(0, 99))
  const live = picks.filter((p) => p.status !== 'withdrawn')
  if (live.length === 0) return []
  const people = unwrap(await db.from('public_players').select('id, display_name').in('id', live.flatMap((p) => p.player_id ?? [])).range(0, 99))
  const names = new Map(people.map((p) => [p.id as string, p.display_name as string | null]))
  return live.map((p) => ({
    player_id: p.player_id,
    name: p.player_id ? names.get(p.player_id) ?? null : 'Junior player',
    role: (p.role ?? 'player') as string,
    position: p.position ?? null,
    status: (p.status ?? 'selected') as string,
  }))
}
