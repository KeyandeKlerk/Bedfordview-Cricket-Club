import { unwrap } from './errors'
import type { Db } from './types'
import type { CheckType, SafeguardingStatus } from '@/lib/safeguarding'

export type SafeguardingCheck = {
  id: string
  check_type: CheckType
  reference: string | null
  issued_on: string
  expires_on: string | null
  status: Exclude<SafeguardingStatus, 'missing'>
  verified_on: string
  verified_by_name: string | null
  notes: string | null
}

/** One person's standing: their latest check of each type, the required types never recorded, and the overall status. */
export type SafeguardingSubject = {
  subject_user_id: string | null
  volunteer_name: string | null
  display_name: string
  email: string | null
  is_coach: boolean
  status: SafeguardingStatus
  checks: SafeguardingCheck[]
  missing: CheckType[]
}

export type MySafeguarding = SafeguardingSubject & { require_for_junior_coaching: boolean; required_types: CheckType[] }

/** Admin: every coach, everyone with a check, and volunteers (worst first). */
export async function listSafeguardingOverview(db: Db): Promise<SafeguardingSubject[]> {
  return unwrap(await db.rpc('list_safeguarding_overview')) as unknown as SafeguardingSubject[]
}

/** The signed-in user's own standing, plus the club's rules. */
export async function getMySafeguarding(db: Db): Promise<MySafeguarding> {
  return unwrap(await db.rpc('my_safeguarding_status')) as unknown as MySafeguarding
}

/** Every check about one account or volunteer (admin; history, not just the latest of each type). */
export async function listChecksFor(db: Db, subject: { userId: string | null; volunteerName: string | null }) {
  let q = db.from('safeguarding_checks').select('*')
  // The register treats a volunteer's name case-insensitively, so their history does too (LIKE wildcards escaped).
  q = subject.userId
    ? q.eq('subject_user_id', subject.userId)
    : q.ilike('volunteer_name', (subject.volunteerName ?? '').replace(/[\\%_]/g, '\\$&'))
  return unwrap(await q.order('issued_on', { ascending: false }).range(0, 99))
}

export type CheckInput = {
  checkId?: string | null
  subjectUserId?: string | null
  volunteerName?: string | null
  checkType: CheckType
  reference?: string | null
  issuedOn: string
  expiresOn?: string | null
  notes?: string | null
}

export async function saveSafeguardingCheck(db: Db, i: CheckInput): Promise<string> {
  return unwrap(await db.rpc('save_safeguarding_check', {
    check_id: (i.checkId ?? null) as unknown as string,
    subject_user_id: (i.subjectUserId ?? null) as unknown as string,
    volunteer_name: (i.volunteerName ?? null) as unknown as string,
    check_type: i.checkType,
    reference: (i.reference ?? null) as unknown as string,
    issued_on: i.issuedOn,
    expires_on: (i.expiresOn ?? null) as unknown as string,
    notes: (i.notes ?? null) as unknown as string,
  })) as string
}

export async function deleteSafeguardingCheck(db: Db, checkId: string): Promise<void> {
  unwrap(await db.rpc('delete_safeguarding_check', { check_id: checkId }))
}

/** For the settings form: the club's safeguarding rules (authenticated read). */
export async function getSafeguardingSettings(db: Db) {
  return unwrap(await db.from('club_settings').select('require_safeguarding_for_junior_coaching, safeguarding_required_types').single())
}
