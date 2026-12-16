import { unwrap } from './errors'
import { allPages, pageRange } from './paging'
import { listGuardedPlayerIds } from './people'
import type { Db } from './types'

/** Squads per team and season, and who a request for availability goes to. */
/** `reachable`: has a login, or a guardian who answers for them. */
export type SquadRow = { team_id: string; player_id: string; reachable: boolean }
export type AskedRow = { window_id: string; player_id: string }

/** Player ids in one team's squad, archived and inactive players included. */
export async function listTeamSquad(db: Db, teamId: string, seasonId: string): Promise<string[]> {
  const rows = await allPages(async (page) => {
    const [a, b] = pageRange({ page })
    return unwrap(await db.from('team_players').select('player_id').eq('team_id', teamId).eq('season_id', seasonId).order('player_id').range(a, b))
  })
  return rows.map((r) => r.player_id)
}

/** Every team's active squad members in a season: the players a request sent now would ask. */
export async function listSeasonSquads(db: Db, seasonId: string): Promise<SquadRow[]> {
  const [guarded, rows] = await Promise.all([listGuardedPlayerIds(db), allPages(async (page) => {
    const [a, b] = pageRange({ page })
    return unwrap(await db.from('team_players').select('team_id, player_id, player:players!inner(user_id, is_active, archived_at)')
      .eq('season_id', seasonId).eq('player.is_active', true).is('player.archived_at', null)
      .order('team_id').order('player_id').range(a, b))
  })])
  const hasGuardian = new Set(guarded)
  return rows.map(({ team_id, player_id, player }) => ({ team_id, player_id, reachable: !!player.user_id || hasGuardian.has(player_id) }))
}

/** Saves the changes against `loaded`, the squad the coach was looking at, so another coach's changes stay; returns the new size. */
export async function saveSquad(db: Db, teamId: string, seasonId: string, playerIds: string[], loaded: string[]): Promise<number> {
  return unwrap(await db.rpc('save_squad', { team_id: teamId, season_id: seasonId, player_ids: playerIds, expected: loaded }))
}

/** The teams these players are in this season (staff, or a member's own players). */
export async function listPlayerTeams(db: Db, seasonId: string, playerIds: string[]): Promise<{ player_id: string; team_id: string }[]> {
  if (!playerIds.length) return []
  return unwrap(await db.from('team_players').select('player_id, team_id').eq('season_id', seasonId).in('player_id', playerIds)
    .order('player_id').order('team_id').range(0, 999))
}

export async function listAskedPlayerIds(db: Db, windowId: string): Promise<string[]> {
  const rows = await allPages(async (page) => {
    const [a, b] = pageRange({ page })
    return unwrap(await db.from('window_asked_players').select('player_id').eq('window_id', windowId).order('player_id').range(a, b))
  })
  return rows.map((r) => r.player_id!)
}

/** Which of these windows ask which of these players (a member's own profile and dependants: a handful of each). */
export async function listAsked(db: Db, windowIds: string[], playerIds: string[]): Promise<AskedRow[]> {
  if (!windowIds.length || !playerIds.length) return []
  return unwrap(await db.from('window_asked_players').select('window_id, player_id').in('window_id', windowIds).in('player_id', playerIds)
    .order('window_id').order('player_id').range(0, 999)) as AskedRow[]
}
