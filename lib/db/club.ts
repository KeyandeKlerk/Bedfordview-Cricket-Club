import type { Database } from '@/lib/database.types'
import type { ModuleKey } from '@/lib/modules'
import { unwrap } from './errors'
import { allPages, firstRow, pageRange, type PageOpts } from './paging'
import type { Db } from './types'

type Tables = Database['public']['Tables']
export type ClubSettings = Tables['club_settings']['Row']
export type ClubSettingsPublic = Omit<ClubSettings, 'bank_name' | 'bank_account_name' | 'bank_account_number' | 'bank_branch_code' | 'audit_retention_years'>
export type Entitlements = Tables['club_entitlements']['Row']
export type Season = Tables['seasons']['Row']
export type Team = Tables['teams']['Row']
export type Competition = Tables['competitions']['Row']
export type Ground = Tables['grounds']['Row']
export type Opponent = Tables['opponents']['Row']

export type Feature = ModuleKey

// Mirrors the anon column-level grant on club_settings; anon must never `select('*')`.
const PUBLIC_SETTINGS_COLUMNS =
  'id, name, short_name, primary_colour, secondary_colour, logo_url, favicon_url, contact_email, timezone, currency, ' +
  'order_ref_prefix, default_scoring_mode, junior_display, default_xi_size, require_admin_mfa, ' +
  'require_membership_for_selection, updated_at, address, social_links, client_type'

export async function getClubSettings(db: Db, opts: { withBank: true }): Promise<ClubSettings>
export async function getClubSettings(db: Db, opts?: { withBank?: false }): Promise<ClubSettingsPublic>
export async function getClubSettings(db: Db, opts?: { withBank?: boolean }): Promise<ClubSettings | ClubSettingsPublic> {
  if (opts?.withBank) {
    // Authenticated-only (anon gets FORBIDDEN from the column grant).
    return unwrap(await db.from('club_settings').select('*').single())
  }
  return unwrap(await db.from('club_settings').select(PUBLIC_SETTINGS_COLUMNS).single()) as unknown as ClubSettingsPublic
}

export async function updateClubSettings(db: Db, patch: Tables['club_settings']['Update']): Promise<ClubSettings> {
  const rows = unwrap(await db.from('club_settings').update(patch).eq('id', true).select())
  return firstRow(rows) // zero rows == RLS (not admin / club suspended)
}

export async function getEntitlements(db: Db): Promise<Entitlements> {
  return unwrap(await db.from('club_entitlements').select('*').single())
}

/** The modules that are on. Anyone may call it (visitors cannot read `club_entitlements`). */
export async function listEnabledModules(db: Db): Promise<ModuleKey[]> {
  return unwrap(await db.rpc('enabled_modules')) as ModuleKey[]
}

export function hasFeature(ent: Pick<Entitlements, 'features'>, name: Feature): boolean {
  const f = ent.features
  return !!f && typeof f === 'object' && !Array.isArray(f) && (f as Record<string, unknown>)[name] === true
}

// ── reference data CRUD ─────────────────────────────────────────────────────

export async function listSeasons(db: Db, opts?: PageOpts): Promise<Season[]> {
  const [a, b] = pageRange(opts)
  return unwrap(await db.from('seasons').select('*').order('start_date', { ascending: false }).range(a, b))
}
export async function createSeason(db: Db, input: Tables['seasons']['Insert']): Promise<Season> {
  return unwrap(await db.from('seasons').insert(input).select().single())
}
export async function updateSeason(db: Db, id: string, patch: Tables['seasons']['Update']): Promise<Season> {
  return firstRow(unwrap(await db.from('seasons').update(patch).eq('id', id).select()))
}

export async function listCompetitions(db: Db, opts?: PageOpts & { seasonId?: string }): Promise<Competition[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('competitions').select('*')
  if (opts?.seasonId) q = q.eq('season_id', opts.seasonId)
  return unwrap(await q.order('name').range(a, b))
}
export async function createCompetition(db: Db, input: Tables['competitions']['Insert']): Promise<Competition> {
  return unwrap(await db.from('competitions').insert(input).select().single())
}
export async function updateCompetition(db: Db, id: string, patch: Tables['competitions']['Update']): Promise<Competition> {
  return firstRow(unwrap(await db.from('competitions').update(patch).eq('id', id).select()))
}
export async function deleteCompetition(db: Db, id: string): Promise<void> {
  firstRow(unwrap(await db.from('competitions').delete().eq('id', id).select('id')))
}

/** Every team with the competitions it is entered in. Staff only: the match count needs the full grant on matches. */
export type TeamWithEntries = Team & { entries: { competition: Pick<Competition, 'id' | 'name' | 'season_id'> }[]; matchCount: number }
export async function listTeams(db: Db): Promise<TeamWithEntries[]> {
  const rows = await allPages(async (page) => {
    const [a, b] = pageRange({ page })
    return unwrap(await db.from('teams')
      .select('*, entries:team_competitions(competition:competitions(id, name, season_id)), matches(count)')
      .order('sort_order').order('name').order('id').range(a, b)) as unknown as (Omit<TeamWithEntries, 'matchCount'> & { matches: { count: number }[] })[]
  })
  return rows.map(({ matches, ...t }) => ({ ...t, matchCount: matches[0]?.count ?? 0 }))
}
/** Teams for public pages, retired ones included. The age group is left out: pages never show it. */
export type PublicTeam = Pick<Team, 'id' | 'name' | 'category' | 'is_active'>
const PUBLIC_TEAM_COLUMNS = 'id, name, category, is_active'
export async function listPublicTeams(db: Db): Promise<PublicTeam[]> {
  return allPages(async (page) => {
    const [a, b] = pageRange({ page })
    return unwrap(await db.from('teams').select(PUBLIC_TEAM_COLUMNS).order('sort_order').order('name').order('id').range(a, b))
  })
}
/** Null for an unknown id, and for one that is not an id at all. */
export async function getPublicTeam(db: Db, id: string): Promise<PublicTeam | null> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null
  return unwrap(await db.from('teams').select(PUBLIC_TEAM_COLUMNS).eq('id', id).maybeSingle())
}
export type TeamInput = Pick<Team, 'name' | 'short_name' | 'category' | 'age_group' | 'is_active'>
export async function createTeam(db: Db, input: TeamInput): Promise<Team> {
  return unwrap(await db.from('teams').insert(input).select().single())
}
export async function updateTeam(db: Db, id: string, patch: Partial<TeamInput>): Promise<Team> {
  return firstRow(unwrap(await db.from('teams').update(patch).eq('id', id).select()))
}
/** Only a team without matches can be deleted (IN_USE otherwise). */
export async function deleteTeam(db: Db, id: string): Promise<void> {
  firstRow(unwrap(await db.from('teams').delete().eq('id', id).select('id')))
}
/** Moves every match to the other team and removes the first; returns how many moved. */
export async function mergeTeams(db: Db, fromId: string, intoId: string): Promise<number> {
  return unwrap(await db.rpc('merge_teams', { from_team_id: fromId, into_team_id: intoId }))
}

export async function listGrounds(db: Db, opts?: PageOpts): Promise<Ground[]> {
  const [a, b] = pageRange(opts)
  return unwrap(await db.from('grounds').select('*').order('name').range(a, b))
}
export async function createGround(db: Db, input: Tables['grounds']['Insert']): Promise<Ground> {
  return unwrap(await db.from('grounds').insert(input).select().single())
}
export async function updateGround(db: Db, id: string, patch: Tables['grounds']['Update']): Promise<Ground> {
  return firstRow(unwrap(await db.from('grounds').update(patch).eq('id', id).select()))
}
export async function deleteGround(db: Db, id: string): Promise<void> {
  firstRow(unwrap(await db.from('grounds').delete().eq('id', id).select('id')))
}

export async function listOpponents(db: Db, opts?: PageOpts): Promise<Opponent[]> {
  const [a, b] = pageRange(opts)
  return unwrap(await db.from('opponents').select('*').order('canonical_name').range(a, b))
}
export async function createOpponent(db: Db, input: Tables['opponents']['Insert']): Promise<Opponent> {
  return unwrap(await db.from('opponents').insert(input).select().single())
}
export async function updateOpponent(db: Db, id: string, patch: Tables['opponents']['Update']): Promise<Opponent> {
  return firstRow(unwrap(await db.from('opponents').update(patch).eq('id', id).select()))
}
export async function deleteOpponent(db: Db, id: string): Promise<void> {
  firstRow(unwrap(await db.from('opponents').delete().eq('id', id).select('id')))
}

// ── coaches of a team ───────────────────────────────────────────────────────

export type TeamCoach = { user_id: string; name: string; team_ids: string[] }

/** Admin: everyone with the coach role, and the teams they coach. */
export async function listCoaches(db: Db): Promise<TeamCoach[]> {
  return unwrap(await db.rpc('list_coaches'))
}

/** Admin: saves the changes against `loaded`, the coaches the admin was looking at, so another admin's changes stay. */
export async function saveTeamCoaches(db: Db, teamId: string, userIds: string[], loaded: string[]): Promise<number> {
  return unwrap(await db.rpc('save_team_coaches', { team_id: teamId, user_ids: userIds, expected: loaded }))
}

/** Whether coaches work with their own teams only (staff read; visitors cannot). */
export async function coachesAreLimited(db: Db): Promise<boolean> {
  return unwrap(await db.from('club_settings').select('limit_coaches_to_teams').single()).limit_coaches_to_teams
}
