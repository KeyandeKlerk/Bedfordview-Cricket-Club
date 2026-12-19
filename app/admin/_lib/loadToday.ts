import 'server-only'
import { createServerDb } from '@/lib/supabase/server'
import { getSession, hasCapability } from '@/lib/db/session'
import { getClubSettings } from '@/lib/db/club'
import { listFixtures, type MatchWithRefs } from '@/lib/db/cricket'
import { getMatchAvailability, getSelection, getWindow, membershipStatus } from '@/lib/db/availability'
import { listAskedPlayerIds } from '@/lib/db/squads'
import { getEmailDeliveryStatus, listEnquiries } from '@/lib/db/content'
import { listOrdersAdmin } from '@/lib/db/commerce'
import { listSafeguardingOverview } from '@/lib/db/safeguarding'
import { getSetupCheckData } from '@/lib/db/setup'
import { getSetupSteps } from '@/lib/onboarding'
import { moduleOn, SELLING } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { getWords } from '@/lib/wording-server'

export type Tone = 'bad' | 'warn' | 'info'
export type AttentionItem = { key: string; href: string; title: string; detail: string; tone: Tone; testId?: string }
export type NextMatch = {
  match: MatchWithRefs
  counts: { yes: number; maybe: number; no: number; none: number | null } | null
  windowId: string | null
  picked: number
  isMatchDay: boolean
}

const sameDay = (a: Date, b: Date, timeZone?: string) =>
  a.toLocaleDateString('en-CA', { timeZone }) === b.toLocaleDateString('en-CA', { timeZone })

/** The admin Today page (redesign §4.4): the next match with its three steps, then everything that needs attention. */
export async function loadToday() {
  const db = await createServerDb()
  const session = await getSession(db)
  const w = await getWords()
  const [settings, enabled] = await Promise.all([getClubSettings(db), getEnabledModules()])
  const tz = settings.timezone ?? undefined
  const isAdmin = hasCapability(session, 'admin')
  const isCoach = hasCapability(session, 'coach')
  const isScorer = hasCapability(session, 'scorer')
  const isShop = hasCapability(session, 'shop')
  const teamOn = moduleOn(enabled, 'team_management')

  // ── Next match: coaches and scorers; a coach limited to some teams sees theirs ──
  let next: NextMatch | null = null
  if ((isCoach || isScorer) && moduleOn(enabled, 'matches')) {
    const from = new Date(Date.now() - 12 * 3_600_000).toISOString()
    const upcoming = await listFixtures(db, { from }).catch(() => [])
    const mine = session.coachedTeamIds && !isAdmin ? upcoming.filter((m) => session.coachedTeamIds!.includes(m.team?.id ?? '')) : upcoming
    const m = mine[0]
    if (m) {
      const windowId = m.availability_window_id ?? null
      let counts: NextMatch['counts'] = null
      let picked = 0
      if (teamOn && isCoach) {
        const [answers, selection, window] = await Promise.all([
          windowId ? getMatchAvailability(db, m.id).catch(() => []) : Promise.resolve([]),
          getSelection(db, m.id).catch(() => []),
          windowId ? getWindow(db, windowId).catch(() => null) : Promise.resolve(null),
        ])
        picked = selection.filter((r) => !r.withdrawn_at).length
        if (windowId) {
          const by = (s: string) => answers.filter((a) => a.status === s).length
          // "No answer" is exact only when the request asks one group about this match (everyone, or one team).
          const oneGroup = !window?.team_ids || window.team_ids.length <= 1
          const asked = oneGroup ? await listAskedPlayerIds(db, windowId).catch(() => null) : null
          const answered = new Set(answers.map((a) => a.player_id))
          counts = { yes: by('available'), maybe: by('tentative'), no: by('unavailable'), none: asked ? asked.filter((id) => !answered.has(id)).length : null }
        }
      }
      next = { match: m, counts, windowId, picked, isMatchDay: sameDay(new Date(m.match_date), new Date(), tz) }
    }
  }

  // ── Needs attention: one row per thing to fix, linking to the screen that fixes it ──
  const items: AttentionItem[] = []
  const tasks: Promise<void>[] = []

  if (isAdmin && moduleOn(enabled, 'juniors')) tasks.push(listSafeguardingOverview(db).then((rows) => {
    const expired = rows.filter((r) => r.status === 'expired').length
    const missing = rows.filter((r) => r.status === 'missing').length
    const expiring = rows.filter((r) => r.status === 'expiring').length
    if (expired || missing) items.push({ key: 'sg', href: '/admin/safeguarding', tone: 'bad', title: 'Safeguarding checks out of date', detail: [expired && `${expired} expired`, missing && `${missing} missing`].filter(Boolean).join(' · ') })
    else if (expiring) items.push({ key: 'sg', href: '/admin/safeguarding', tone: 'warn', title: 'Safeguarding checks ending soon', detail: `${expiring} within 30 days` })
  }).catch(() => {}))

  if (next && next.picked > 0 && isCoach && moduleOn(enabled, 'memberships')) tasks.push(getSelection(db, next.match.id).then(async (sel) => {
    const ids = sel.filter((r) => !r.withdrawn_at).map((r) => r.player_id)
    const without = (await membershipStatus(db, ids)).filter((r) => !r.is_member).length
    if (without) items.push({ key: 'mem', href: `/admin/matches/${next!.match.id}/select`, tone: 'warn', title: `${without} selected without a membership`, detail: `For ${next!.match.team?.name ?? 'the next match'} vs ${next!.match.opponent?.canonical_name ?? 'TBC'}` })
  }).catch(() => {}))

  if (isAdmin) tasks.push(listEnquiries(db, { status: 'new' }).then((rows) => {
    if (rows.length) items.push({ key: 'enq', href: '/admin/enquiries', tone: 'info', title: `${rows.length} new message${rows.length === 1 ? '' : 's'}`, detail: 'From the contact form' })
  }).catch(() => {}))

  if (isShop) tasks.push(listOrdersAdmin(db, { status: 'pending_payment' }).then((rows) => {
    const proofs = rows.filter((o) => o.proof_path).length
    if (proofs) items.push({ key: 'proof', href: '/admin/orders', tone: 'warn', title: `${proofs} proof${proofs === 1 ? '' : 's'} of payment to check`, detail: 'Check the payment and mark the order paid' })
    else if (rows.length && moduleOn(enabled, SELLING)) items.push({ key: 'unpaid', href: '/admin/orders', tone: 'info', title: `${rows.length} order${rows.length === 1 ? '' : 's'} awaiting payment`, detail: 'No proof of payment yet' })
  }).catch(() => {}))

  if (isAdmin) tasks.push(getEmailDeliveryStatus(db).then((s) => {
    if (s.enabled && s.failed > 0) items.push({ key: 'email', href: '/admin/settings#email', tone: 'bad', title: `${s.failed} email${s.failed === 1 ? '' : 's'} not delivered`, detail: 'See which, and send them again' })
  }).catch(() => {}))

  if (isAdmin) tasks.push(getSetupCheckData(db, { admin: true }).then((data) => {
    const steps = getSetupSteps(data, { admin: true, coach: true })
    const left = steps.filter((s) => !s.done).length
    if (left) items.push({ key: 'setup', href: '/admin/setup', tone: 'info', testId: 'setup-banner', title: `Finish setting up your ${w.org}`, detail: `${steps.length - left} of ${steps.length} done` })
  }).catch(() => {}))

  await Promise.all(tasks)
  const order: Record<Tone, number> = { bad: 0, warn: 1, info: 2 }
  items.sort((a, b) => order[a.tone] - order[b.tone])

  return { settings, enabled, isAdmin, isCoach, isScorer, isShop, next, items, tz, scoringOn: moduleOn(enabled, 'scoring'), teamOn }
}
