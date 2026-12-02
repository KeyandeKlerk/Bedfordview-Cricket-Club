import { describe, it, expect } from 'vitest'
import { anonDb, signInAs } from './helpers'
import { isDbError } from '@/lib/db/errors'
import {
  getClubSettings, updateClubSettings, getEntitlements, hasFeature,
  listSeasons, createSeason, updateSeason,
  listCompetitions, listGrounds, createGround, updateGround, deleteGround,
  listOpponents, createOpponent, updateOpponent,
} from '@/lib/db/club'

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
})
