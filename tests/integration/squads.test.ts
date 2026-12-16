import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { signInAs, serviceDb } from './helpers'
import { createTeam, deleteTeam, listSeasons } from '@/lib/db/club'
import { createWindow, deleteWindow } from '@/lib/db/availability'
import { isDbError } from '@/lib/db/errors'
import { listGuardedPlayerIds, listMyDependants } from '@/lib/db/people'
import { listAsked, listAskedPlayerIds, listSeasonSquads, listTeamSquad, saveSquad } from '@/lib/db/squads'
import { getSession } from '@/lib/db/session'

describe('squads', () => {
  let teamId: string, seasonId: string, windowId: string, me: string, kid: string
  beforeAll(async () => {
    const admin = await signInAs('admin')
    teamId = (await createTeam(admin, { name: `Squad ${Date.now()}`, short_name: null, category: 'senior', age_group: null, is_active: true })).id
    seasonId = (await listSeasons(admin)).find(s => s.is_active)!.id
    me = (await getSession(await signInAs('player')))!.playerId!
    kid = (await listMyDependants(await signInAs('guardian')))[0].id
  })
  afterAll(async () => {
    const admin = await signInAs('admin')
    if (windowId) await deleteWindow(admin, windowId)
    await deleteTeam(admin, teamId)
  })

  it('a coach saves and reads a squad, with a junior in a senior team', async () => {
    const coach = await signInAs('coach')
    expect(await saveSquad(coach, teamId, seasonId, [me, kid], [])).toBe(2)
    expect((await listTeamSquad(coach, teamId, seasonId)).sort()).toEqual([me, kid].sort())
    await serviceDb().from('players').update({ is_active: false }).eq('id', kid)
    try {
      // Only active players are asked, so only they are counted.
      expect((await listSeasonSquads(coach, seasonId)).filter(r => r.team_id === teamId)).toEqual([{ team_id: teamId, player_id: me, reachable: true }])
    } finally { await serviceDb().from('players').update({ is_active: true }).eq('id', kid) }
    await expect(saveSquad(await signInAs('player'), teamId, seasonId, [], [])).rejects.toSatisfy(e => isDbError(e, 'FORBIDDEN'))
  })

  it('a request to the team asks its squad and nobody else', async () => {
    const coach = await signInAs('coach')
    const w = await createWindow(coach, { title: 'Squad only', season_id: seasonId, starts_on: '2030-01-05', ends_on: '2030-01-06', deadline: '2030-01-04T10:00:00Z', team_ids: [teamId] })
    windowId = w.id
    expect(w.team_ids).toEqual([teamId])
    expect((await listAskedPlayerIds(coach, w.id)).sort()).toEqual([me, kid].sort())
    const guardian = await signInAs('guardian')
    expect(await listAsked(guardian, [w.id], [kid])).toEqual([{ window_id: w.id, player_id: kid }])
    expect(await listAsked(guardian, [], [kid])).toEqual([])
  })

  it('a coach can tell which players a guardian answers for', async () => {
    expect((await listGuardedPlayerIds(await signInAs('coach')))).toContain(kid)
  })
})
