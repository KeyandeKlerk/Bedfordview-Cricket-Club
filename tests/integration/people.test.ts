import { describe, it, expect } from 'vitest'
import { anonDb, serviceDb, signInAs } from './helpers'
import type { Db } from '@/lib/db/types'
import { isDbError } from '@/lib/db/errors'
import {
  listSquad, listPlayersAdmin, createPlayer, setPlayerActive, archivePlayer, updatePlayer,
  getPlayerPrivate, updatePlayerPrivate, createMyPlayer, addDependant, listMyDependants,
  submitClaim, cancelClaim, listClaims, reviewClaim, giveConsent, withdrawConsent,
  listRoles, grantRole, revokeRole,
} from '@/lib/db/people'

let n = 0
async function freshUser(): Promise<{ db: Db; id: string; email: string }> {
  const email = `t3-${Date.now()}-${n++}@local.test`
  const { data, error } = await serviceDb().auth.admin.createUser({ email, password: 'Password123!', email_confirm: true })
  if (error) throw error
  const db = anonDb()
  const r = await db.auth.signInWithPassword({ email, password: 'Password123!' })
  if (r.error) throw r.error
  return { db, id: data.user.id, email }
}
const adultDob = '1990-05-05'
const juniorDob = () => `${new Date().getFullYear() - 10}-01-01`

describe('people', () => {
  it('squad_lists_active_only', async () => {
    const coach = await signInAs('coach')
    const p = await createPlayer(coach, { first_name: 'Inactive', last_name: `Sq${Date.now()}`, is_active: false })
    const squad = await listSquad(anonDb())
    expect(squad.length).toBeGreaterThan(0)
    expect(squad.every((s) => s.is_active)).toBe(true)
    expect(squad.find((s) => s.id === p.id)).toBeUndefined()
  })

  it('create_my_player_flow', async () => {
    const u = await freshUser()
    const pid = await createMyPlayer(u.db, { first_name: 'Neo', last_name: 'Signup', date_of_birth: adultDob, phone: '0821234567' })
    expect(pid).toBeTruthy()
    const coach = await signInAs('coach')
    const pending = await listPlayersAdmin(coach, { status: 'pending' })
    expect(pending.find((p) => p.id === pid)).toBeTruthy()
    expect((await listSquad(coach)).find((p) => p.id === pid)).toBeUndefined()
    await setPlayerActive(coach, pid, true)
    expect((await listSquad(coach)).find((p) => p.id === pid)).toBeTruthy()
    expect((await listPlayersAdmin(coach, { status: 'active' })).find((p) => p.id === pid)).toBeTruthy()
    expect((await listPlayersAdmin(coach, { status: 'pending' })).find((p) => p.id === pid)).toBeUndefined()
    const priv = await getPlayerPrivate(u.db, pid)
    expect(priv?.email).toBe(u.email)
    await updatePlayerPrivate(u.db, pid, { phone: '0829999999' })
    expect((await getPlayerPrivate(u.db, pid))?.phone).toBe('0829999999')
  })

  it('create_my_player_rejects_minor', async () => {
    const u = await freshUser()
    await expect(createMyPlayer(u.db, { first_name: 'Kid', last_name: 'X', date_of_birth: juniorDob() }))
      .rejects.toSatisfy((e) => isDbError(e, 'INVALID_INPUT'))
  })

  it('add_dependant_pending_until_activated', async () => {
    const g = await freshUser()
    const pid = await addDependant(g.db, { first_name: 'Junior', last_name: 'Dep', date_of_birth: juniorDob(), relationship: 'parent' })
    const deps = await listMyDependants(g.db)
    expect(deps.map((d) => d.id)).toContain(pid)
    expect(deps.find((d) => d.id === pid)?.is_active).toBe(false)
    const coach = await signInAs('coach')
    expect((await listPlayersAdmin(coach, { status: 'pending' })).find((p) => p.id === pid)).toBeTruthy()
    expect((await listSquad(anonDb())).find((p) => p.id === pid)).toBeUndefined()
    await setPlayerActive(coach, pid, true)
    expect((await listSquad(anonDb())).find((p) => p.id === pid)).toBeTruthy()
  })

  it('archive_player', async () => {
    const coach = await signInAs('coach')
    const p = await createPlayer(coach, { first_name: 'Arch', last_name: `Ive${Date.now()}` })
    await archivePlayer(coach, p.id)
    expect((await listPlayersAdmin(coach, { status: 'archived' })).find((x) => x.id === p.id)).toBeTruthy()
    expect((await listPlayersAdmin(coach, { status: 'active' })).find((x) => x.id === p.id)).toBeUndefined()
    expect((await updatePlayer(coach, p.id, { jersey_number: 99 })).jersey_number).toBe(99)
  })

  it('claim_submit_and_review', async () => {
    const coach = await signInAs('coach')
    const admin = await signInAs('admin')
    const p = await createPlayer(coach, { first_name: 'Claim', last_name: `Me${Date.now()}`, is_active: true })
    const u = await freshUser()
    const claimId = await submitClaim(u.db, p.id, 'it is me')
    const claims = await listClaims(admin)
    expect(claims.find((c) => c.id === claimId)?.status).toBe('pending')
    await expect(submitClaim((await freshUser()).db, p.id)).rejects.toSatisfy((e) => isDbError(e, 'CLAIM_EXISTS'))
    await reviewClaim(admin, claimId, true, 'ok')
    expect((await listClaims(admin)).find((c) => c.id === claimId)?.status).toBe('approved')

    const p2 = await createPlayer(coach, { first_name: 'Claim', last_name: `Two${Date.now()}`, is_active: true })
    const u2 = await freshUser()
    const c2 = await submitClaim(u2.db, p2.id)
    await cancelClaim(u2.db, c2)
    expect((await listClaims(admin)).find((c) => c.id === c2)?.status).toBe('cancelled')
  })

  it('consent_give_and_withdraw', async () => {
    const g = await freshUser()
    const pid = await addDependant(g.db, { first_name: 'Con', last_name: 'Sent', date_of_birth: juniorDob(), relationship: 'guardian' })
    await giveConsent(g.db, pid, 'guardian_consent', 'v1')
    const { data } = await g.db.from('consents').select('id, withdrawn_at').eq('subject_player_id', pid)
    expect(data).toHaveLength(1)
    await withdrawConsent(g.db, data![0].id)
    const after = await g.db.from('consents').select('withdrawn_at').eq('id', data![0].id).single()
    expect(after.data?.withdrawn_at).toBeTruthy()
  })

  it('grant_revoke_role_admin_only', async () => {
    const u = await freshUser()
    const admin = await signInAs('admin')
    const coach = await signInAs('coach')
    await expect(grantRole(coach, u.id, 'scorer')).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
    await grantRole(admin, u.id, 'scorer')
    expect((await listRoles(admin)).some((r) => r.user_id === u.id && r.role === 'scorer')).toBe(true)
    await expect(revokeRole(coach, u.id, 'scorer')).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
    await revokeRole(admin, u.id, 'scorer')
    expect((await listRoles(admin)).some((r) => r.user_id === u.id)).toBe(false)
  })
})
