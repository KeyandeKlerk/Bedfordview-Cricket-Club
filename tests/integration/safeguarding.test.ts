import { beforeAll, describe, expect, it } from 'vitest'
import { anonDb, loadAdminEnv, serviceDb, signInAs } from './helpers'
import { getMySafeguarding, listChecksFor, listSafeguardingOverview, saveSafeguardingCheck } from '@/lib/db/safeguarding'
import { listPlayerAgeGroups } from '@/lib/db/age-groups'
import { setPlayerDateOfBirth } from '@/lib/db/people'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import { listAuditEvents } from '@/lib/db/audit'
import { tag } from '../e2e/helpers/db'

beforeAll(() => loadAdminEnv())
const today = () => new Date().toISOString().slice(0, 10)

describe('safeguarding register (P4-15)', () => {
  it('admin records for a coach; coach sees only their own; others and anon are refused', async () => {
    const svc = serviceDb()
    const { data: users } = await svc.auth.admin.listUsers({ perPage: 1000 })
    const coachId = users.users.find((u) => u.email === 'coach@local.test')!.id
    const admin = await signInAs('admin')
    const id = await saveSafeguardingCheck(admin, { subjectUserId: coachId, checkType: 'first_aid', reference: `FA-${tag()}`, issuedOn: today(), expiresOn: null })
    try {
      const coach = await signInAs('coach')
      const mine = await getMySafeguarding(coach)
      expect(mine.checks.some((c) => c.id === id)).toBe(true)
      await expect(listSafeguardingOverview(coach)).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(saveSafeguardingCheck(coach, { subjectUserId: coachId, checkType: 'nrso', issuedOn: today() })).rejects.toMatchObject({ code: 'FORBIDDEN' })
      const overview = await listSafeguardingOverview(admin)
      expect(overview.find((s) => s.subject_user_id === coachId)?.checks.length).toBeGreaterThan(0)
      const player = await signInAs('player')
      expect((await player.from('safeguarding_checks').select('id')).data).toEqual([])
      expect((await anonDb().from('safeguarding_checks').select('id')).error).not.toBeNull()
      expect((await anonDb().from('player_age_groups').select('*')).error).not.toBeNull()
    } finally {
      await svc.from('safeguarding_checks').delete().eq('id', id)
    }
  })

  it('erasing a coach account removes their checks and redacts the audit trail', async () => {
    const { eraseOwnAccount } = await import('@/lib/db/admin/accounts')
    const svc = serviceDb()
    const email = `coach-erase-${tag()}@local.test`
    const password = 'Password123!'
    const created = await svc.auth.admin.createUser({ email, password, email_confirm: true })
    const uid = created.data.user!.id
    await svc.from('user_roles').insert({ user_id: uid, role: 'coach' })
    const ref = `SECRET-${tag()}`
    const id = await saveSafeguardingCheck(await signInAs('admin'), { subjectUserId: uid, checkType: 'nrso', reference: ref, issuedOn: today() })
    const user = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
    await user.auth.signInWithPassword({ email, password })
    expect((await getMySafeguarding(user)).checks).toHaveLength(1)
    await eraseOwnAccount(user, password)
    expect((await svc.from('safeguarding_checks').select('id').eq('id', id)).data).toEqual([])
    const audit = await listAuditEvents(await signInAs('admin'), { table_name: 'safeguarding_checks', page_size: 200 })
    const mine = audit.filter((e) => JSON.stringify(e).includes(id) || JSON.stringify(e).includes('SECRET-'))
    expect(mine.length).toBeGreaterThan(0)
    expect(JSON.stringify(mine)).not.toContain(ref)
    expect(JSON.stringify(mine)).not.toContain(uid)
  })

  it('a volunteer typed in different case is one person, with every record in their history', async () => {
    const admin = await signInAs('admin')
    const name = `Vol_100% ${tag()}`
    const ids = [
      await saveSafeguardingCheck(admin, { volunteerName: name, checkType: 'nrso', issuedOn: today() }),
      await saveSafeguardingCheck(admin, { volunteerName: name.toUpperCase(), checkType: 'first_aid', issuedOn: today() }),
      // Differs only where the name has LIKE wildcards: someone else.
      await saveSafeguardingCheck(admin, { volunteerName: name.replace('_', 'x'), checkType: 'nrso', issuedOn: today() }),
    ]
    try {
      const people = (await listSafeguardingOverview(admin)).filter((s) => s.volunteer_name?.toLowerCase() === name.toLowerCase())
      expect(people).toHaveLength(1)
      const history = await listChecksFor(admin, { userId: null, volunteerName: people[0].volunteer_name })
      expect(history.map((r) => r.id).sort()).toEqual(ids.slice(0, 2).sort())
    } finally {
      await serviceDb().from('safeguarding_checks').delete().in('id', ids)
    }
  })

  it('an admin sets a date of birth for any player; a coach cannot', async () => {
    const svc = serviceDb()
    const { data } = await svc.from('players').insert({ first_name: 'Dob', last_name: tag(), is_active: true }).select('id').single().throwOnError()
    try {
      await expect(setPlayerDateOfBirth(await signInAs('coach'), data!.id, '1990-01-01')).rejects.toMatchObject({ code: 'NOT_FOUND' })
      const admin = await signInAs('admin')
      await setPlayerDateOfBirth(admin, data!.id, '1990-01-01')
      expect((await listPlayerAgeGroups(admin)).get(data!.id)?.age_group).toBe('Senior')
    } finally {
      await svc.from('players').delete().eq('id', data!.id)
    }
  })

  it('a coach reads age groups, never a date of birth', async () => {
    const groups = await listPlayerAgeGroups(await signInAs('coach'))
    for (const g of groups.values()) expect(Object.keys(g).sort()).toEqual(['age_group', 'age_group_rank', 'flag_mismatch', 'player_id'])
  })
})
