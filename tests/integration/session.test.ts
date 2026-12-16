import { describe, it, expect } from 'vitest'
import { anonDb, signInAs } from './helpers'
import { getSession, hasCapability, listMyRoles } from '@/lib/db/session'

describe('session', () => {
  it('admin_capabilities', async () => {
    const s = await getSession(await signInAs('admin'))
    expect(s.email).toBe('admin@local.test')
    for (const c of ['admin', 'coach', 'scorer', 'shop'] as const) expect(hasCapability(s, c)).toBe(true)
  })
  it('scorer_is_not_shop', async () => {
    const s = await getSession(await signInAs('scorer'))
    expect(hasCapability(s, 'scorer')).toBe(true)
    expect(hasCapability(s, 'shop')).toBe(false)
    expect(hasCapability(s, 'admin')).toBe(false)
  })
  it('player_has_player_id', async () => {
    const s = await getSession(await signInAs('player'))
    expect(s.playerId).toBeTruthy()
  })
  it('guardian_has_dependants', async () => {
    const s = await getSession(await signInAs('guardian'))
    expect(s.dependantIds.length).toBeGreaterThan(0)
  })
  it('anon_session_empty', async () => {
    const s = await getSession(anonDb())
    expect(s).toEqual({ userId: null, email: null, capabilities: [], roles: [], playerId: null, dependantIds: [], coachedTeamIds: null })
  })
  it('list_my_roles_reads_own_rows', async () => {
    expect(await listMyRoles(await signInAs('shop'))).toContain('shop')
    expect(await listMyRoles(await signInAs('player'))).toEqual([])
  })
})
