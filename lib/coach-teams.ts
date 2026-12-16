import type { Session } from '@/lib/db/session'

/** Why a coach cannot change something that belongs to another team. */
export const OTHER_TEAM_HINT = 'You don’t coach this team'
export const OTHER_PLAYER_HINT = 'This player is in another team’s squad'

type Coach = Pick<Session, 'coachedTeamIds'>

/** Whether the club's limit (coaches work with their own teams only) leaves this team open to the caller. */
export function coachesTeam(s: Coach, teamId: string): boolean {
  return s.coachedTeamIds === null || s.coachedTeamIds.includes(teamId)
}

/** The teams the caller may work with. */
export function ownTeams<T extends { id: string }>(s: Coach, teams: T[]): T[] {
  return teams.filter((t) => coachesTeam(s, t.id))
}

/** A limited coach nobody has given a team yet. */
export function hasNoTeam(s: Coach): boolean {
  return s.coachedTeamIds?.length === 0
}

/** A request the caller may change: a limited coach's must go to their own teams only. */
export function ownsRequest(s: Coach, teamIds: string[] | null): boolean {
  return s.coachedTeamIds === null || (!!teamIds?.length && teamIds.every((id) => coachesTeam(s, id)))
}

/** A request worth listing for the caller: sent to everyone, or to one of their teams. */
export function seesRequest(s: Coach, teamIds: string[] | null): boolean {
  return s.coachedTeamIds === null || teamIds === null || teamIds.some((id) => coachesTeam(s, id))
}
