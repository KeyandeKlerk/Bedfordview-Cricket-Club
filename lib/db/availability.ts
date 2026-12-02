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
export type Reliability = Views['player_reliability']['Row']
export type MembershipStatus = Views['player_membership_status']['Row']

export type WindowInput = Pick<Tables['availability_windows']['Insert'], 'season_id' | 'title' | 'starts_on' | 'ends_on' | 'deadline'>
export type WindowPatch = Partial<Omit<WindowInput, 'season_id'>>
export type SelectionPick = { player_id: string; position?: number | null; role?: 'player' | 'reserve' | '12th_man'; override_reason?: string | null }

const WINDOW_COLUMNS = 'id, season_id, title, starts_on, ends_on, deadline, created_by, created_at, updated_at'
const SELECTION_COLUMNS =
  'match_id, player_id, status, position, role, override_reason, announced_at, confirmed_at, confirmed_by, ' +
  'withdrawn_at, withdrawn_reason, withdrawal_kind, withdrawn_by, selected_by, created_at, updated_at'
const RESPONSES_PAGE = 500 // per-window list: at most one row per player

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
  competition: { name: string; category: string } | null
  opponent: { canonical_name: string } | null
}

/** Matches attached to an availability window (a weekend has a handful). */
export async function listWindowMatches(db: Db, windowId: string): Promise<WindowMatch[]> {
  return unwrap(
    await db.from('matches').select('id, match_date, competition:competitions(name, category), opponent:opponents(canonical_name)')
      .eq('availability_window_id', windowId).order('match_date').order('id').range(0, 49),
  ) as unknown as WindowMatch[]
}

export async function createWindow(db: Db, input: WindowInput): Promise<AvailabilityWindow> {
  return unwrap(await db.from('availability_windows').insert(input).select(WINDOW_COLUMNS).single()) as unknown as AvailabilityWindow
}

export async function updateWindow(db: Db, id: string, patch: WindowPatch): Promise<AvailabilityWindow> {
  return firstRow(unwrap(await db.from('availability_windows').update(patch).eq('id', id).select(WINDOW_COLUMNS)), 'NOT_FOUND') as unknown as AvailabilityWindow
}

/** Admin only (RLS); matches linked to the window are unlinked by the FK (`on delete set null`). */
export async function deleteWindow(db: Db, id: string): Promise<void> {
  firstRow(unwrap(await db.from('availability_windows').delete().eq('id', id).select('id')))
}

/** Upcoming matches not yet attached to any window (candidates to link). */
export async function listUnlinkedUpcomingMatches(db: Db): Promise<WindowMatch[]> {
  return unwrap(
    await db.from('matches').select('id, match_date, competition:competitions(name, category), opponent:opponents(canonical_name)')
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

/** Coach/admin: every response for the window (RLS limits others to own + dependants). */
export async function getWindowResponses(db: Db, windowId: string): Promise<PlayerAvailability[]> {
  return unwrap(await db.from('player_availability').select('*').eq('window_id', windowId).order('submitted_at').order('player_id').range(0, RESPONSES_PAGE - 1))
}

/** The caller's own and dependants' responses for the window. */
export async function getMyAvailability(db: Db, windowId: string): Promise<PlayerAvailability[]> {
  return unwrap(await db.from('player_availability').select('*').eq('window_id', windowId).order('player_id').range(0, 99))
}

export async function submitAvailability(db: Db, windowId: string, playerId: string, status: AvailabilityStatus, note?: string): Promise<void> {
  unwrap(await db.rpc('submit_availability', { window_id: windowId, player_id: playerId, status, note: note ?? '' }))
}

// ── selection ───────────────────────────────────────────────────────────────

/**
 * Coach: every pick (announced or not). Anyone else: announced picks via `public_selections`, with the caller's
 * own / dependants' full rows merged over them. Anon never touches `selections` (no privilege).
 */
export async function getSelection(db: Db, matchId: string): Promise<SelectionEntry[]> {
  const pub = unwrap(await db.from('public_selections').select('*').eq('match_id', matchId).order('position').order('player_id').range(0, 99)) as unknown as SelectionEntry[]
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
