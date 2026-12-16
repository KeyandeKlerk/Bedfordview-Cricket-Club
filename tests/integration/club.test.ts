import { describe, it, expect } from 'vitest'
import { anonDb, signInAs } from './helpers'
import { isDbError } from '@/lib/db/errors'
import {
  getClubSettings, updateClubSettings, getEntitlements, hasFeature,
  listSeasons, createSeason, updateSeason,
  listCompetitions, createCompetition, updateCompetition, deleteCompetition, listGrounds, createGround, updateGround, deleteGround,
  listOpponents, createOpponent, updateOpponent, deleteOpponent, listTeams, createTeam, updateTeam, deleteTeam, mergeTeams,
} from '@/lib/db/club'
import { createFixture, deleteFixture, getMatch, listFixtures } from '@/lib/db/cricket'

describe('club', () => {
  it('anon_settings_without_bank', async () => {
    const s = await getClubSettings(anonDb())
    expect(s.name).toBeTruthy()
    expect(s).not.toHaveProperty('bank_name')
    expect(s).not.toHaveProperty('bank_account_number')
  })

  it('member_settings_with_bank', async () => {
    const s = await getClubSettings(await signInAs('player'), { withBank: true })
    expect(s).toHaveProperty('bank_name')
    expect(s).toHaveProperty('bank_account_number')
  })

  it('anon_with_bank_is_forbidden', async () => {
    await expect(getClubSettings(anonDb(), { withBank: true })).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
  })

  it('coach_cannot_update_settings', async () => {
    await expect(updateClubSettings(await signInAs('coach'), { contact_email: 'x@example.com' }))
      .rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
  })

  it('admin_updates_settings', async () => {
    const db = await signInAs('admin')
    const before = await getClubSettings(db)
    const updated = await updateClubSettings(db, { contact_email: 'club@example.com' })
    expect(updated.contact_email).toBe('club@example.com')
    await updateClubSettings(db, { contact_email: before.contact_email })
  })

  it('entitlements_and_hasFeature', async () => {
    const ent = await getEntitlements(await signInAs('player'))
    expect(hasFeature(ent, 'shop')).toBe(true)
    expect(hasFeature({ ...ent, features: { shop: false } }, 'shop')).toBe(false)
    expect(hasFeature({ ...ent, features: {} }, 'juniors')).toBe(false)
  })

  it('anon_lists_reference_data_paginated', async () => {
    const db = anonDb()
    expect((await listSeasons(db)).length).toBeGreaterThan(0)
    expect(await listCompetitions(db)).toBeInstanceOf(Array)
    expect(await listGrounds(db)).toBeInstanceOf(Array)
    expect(await listOpponents(db)).toBeInstanceOf(Array)
    expect(await listSeasons(db, { page: 9999 })).toEqual([])
  })

  it('admin_crud_ground_and_opponent_season', async () => {
    const db = await signInAs('admin')
    const tag = Date.now()
    const g = await createGround(db, { name: `Ground ${tag}` })
    const g2 = await updateGround(db, g.id, { location: 'Here' })
    expect(g2.location).toBe('Here')
    await deleteGround(db, g.id)
    expect((await listGrounds(db)).find((x) => x.id === g.id)).toBeUndefined()

    const o = await createOpponent(db, { canonical_name: `Opp ${tag}` })
    expect((await updateOpponent(db, o.id, { short_name: 'OPP' })).short_name).toBe('OPP')

    const s = await createSeason(db, { name: `Season ${tag}`, start_date: '2099-01-01', end_date: '2099-12-31', is_active: false })
    expect((await updateSeason(db, s.id, { name: `S2 ${tag}` })).name).toBe(`S2 ${tag}`)
  })

  it('coach_cannot_create_ground', async () => {
    await expect(createGround(await signInAs('coach'), { name: 'nope' }))
      .rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
  })

  it('competition_crud_and_season_filter', async () => {
    const admin = await signInAs('admin')
    const coach = await signInAs('coach')
    const tag = Date.now()
    const s1 = await createSeason(admin, { name: `Filter A ${tag}`, start_date: '2098-01-01', end_date: '2098-12-31', is_active: false })
    const s2 = await createSeason(admin, { name: `Filter B ${tag}`, start_date: '2097-01-01', end_date: '2097-12-31', is_active: false })
    // Competitions are admin-only (20261204001200); coaches read them but cannot write.
    await expect(createCompetition(coach, { name: `Coach comp ${tag}`, season_id: s1.id })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const c = await createCompetition(admin, { name: `Comp ${tag}`, season_id: s1.id })
    expect((await listCompetitions(coach, { seasonId: s1.id })).map((x) => x.id)).toEqual([c.id])
    expect(await listCompetitions(admin, { seasonId: s2.id })).toEqual([])
    expect((await updateCompetition(admin, c.id, { name: `Comp2 ${tag}` })).name).toBe(`Comp2 ${tag}`)
    await deleteCompetition(admin, c.id)
    expect(await listCompetitions(admin, { seasonId: s1.id })).toEqual([])
  })

  it('teams: admin adds, merges and deletes; a friendly needs no competition', async () => {
    const admin = await signInAs('admin')
    const coach = await signInAs('coach')
    const tag = Date.now()
    const input = (name: string) => ({ name: `${name} ${tag}`, short_name: null, category: 'junior', age_group: null, is_active: true })
    await expect(createTeam(coach, input('Coach side'))).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const a = await createTeam(admin, input('Side A'))
    const b = await createTeam(admin, input('Side B'))
    const [[opponent], [season]] = await Promise.all([listOpponents(coach), listSeasons(coach)])
    const match = await createFixture(coach, {
      season_id: season.id, team_id: a.id, competition_id: null, opponent_id: opponent.id, ground_id: null,
      match_date: new Date(Date.now() + 40 * 86400_000).toISOString(), match_format: 't20', scoring_mode: 'club',
      overs_per_innings: 20, xi_size: 11, last_man_stands: false,
    })
    const read = await getMatch(anonDb(), match.id)
    expect([read.competition, read.team.name]).toEqual([null, a.name])
    expect((await listFixtures(anonDb(), { category: 'junior' })).map((m) => m.id)).toContain(match.id)
    expect((await listFixtures(anonDb(), { category: 'senior' })).map((m) => m.id)).not.toContain(match.id)
    expect((await listTeams(anonDb())).find((t) => t.id === a.id)).toMatchObject({ matchCount: 1, entries: [] })
    await expect(deleteTeam(admin, a.id)).rejects.toMatchObject({ code: 'IN_USE' })
    expect(await mergeTeams(admin, a.id, b.id)).toBe(1)
    expect((await getMatch(anonDb(), match.id)).team.id).toBe(b.id)
    await deleteFixture(admin, match.id)
    expect((await updateTeam(admin, b.id, { is_active: false })).is_active).toBe(false)
    await deleteTeam(admin, b.id)
  })

  it('deleting_referenced_reference_data_is_in_use', async () => {
    const admin = await signInAs('admin')
    const seeded = (await listCompetitions(admin))[0]
    await expect(deleteCompetition(admin, seeded.id)).rejects.toSatisfy((e) => isDbError(e, 'IN_USE'))
  })

  it('opponent_delete_and_repeat_delete_refused', async () => {
    const admin = await signInAs('admin')
    const o = await createOpponent(admin, { canonical_name: `Del Opp ${Date.now()}` })
    await deleteOpponent(admin, o.id)
    expect((await listOpponents(admin)).find((x) => x.id === o.id)).toBeUndefined()
    await expect(deleteOpponent(admin, o.id)).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
    await expect(deleteGround(await signInAs('coach'), o.id)).rejects.toBeTruthy()
  })
})
