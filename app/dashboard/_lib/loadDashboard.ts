import { redirect } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import { getSession, hasCapability } from '@/lib/db/session'
import { getMyPlayer, hasPendingClaim, listMyDependants, listPlayersAdmin } from '@/lib/db/people'
import { listFixtures, listLiveMatches, listResults } from '@/lib/db/cricket'
import { listAsked, listPlayerTeams } from '@/lib/db/squads'
import { getAnnouncedXi, getMyAvailability, listMySelections, listWindowMatches, listWindows, membershipStatus } from '@/lib/db/availability'
import { getClubSettings, listCompetitions, listOpponents, listSeasons, listTeams } from '@/lib/db/club'
import { listMyOrders, listOrdersAdmin } from '@/lib/db/commerce'
import { countUnreadNotifications } from '@/lib/db/content'
import { getSetupSteps, isOnboarded } from '@/lib/onboarding'
import { getSetupAdminFacts } from '@/lib/db/setup'
import { moduleOn, SELLING } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { getWords } from '@/lib/wording-server'
import { profileCardState } from '@/lib/profile-state'
import { availabilityTodos, selectionState, selectionTodos, type AvailabilityTodo, type SelectionState, type TodoMatch } from '@/lib/my-club'

/** Everything "My club" (redesign §4.3) shows: the to-do list first, then the season, then the links. */
export async function loadDashboard() {
  const db = await createServerDb()
  const session = await getSession(db)
  if (!session.userId) redirect('/login')

  const isAdminRole = hasCapability(session, 'admin')
  const isCoachRole = hasCapability(session, 'coach')
  const isScorerRole = hasCapability(session, 'scorer')
  const isShopRole = hasCapability(session, 'shop')
  const hasStaffRole = session.capabilities.length > 0

  const [settings, enabled, seasons, myPlayer, pendingClaim, dependants, liveMatches] = await Promise.all([
    getClubSettings(db),
    getEnabledModules(),
    listSeasons(db).catch(() => []),
    session.playerId ? getMyPlayer(db, session.userId) : Promise.resolve(null),
    session.playerId ? Promise.resolve(false) : hasPendingClaim(db, session.userId),
    session.dependantIds.length ? listMyDependants(db).catch(() => []) : Promise.resolve([]),
    listLiveMatches(db).catch(() => []),
  ])
  const tz = settings.timezone ?? undefined
  const matchesOn = moduleOn(enabled, 'matches')
  const teamOn = moduleOn(enabled, 'team_management')
  const season = seasons.find((s) => s.is_active) ?? null

  // The people this member answers for: themselves (null name) and each child (their first name).
  const people = new Map<string, string | null>()
  if (session.playerId) people.set(session.playerId, null)
  for (const d of dependants) people.set(d.id, d.first_name)
  const myPlayers = [...people.keys()]

  const [upcoming, windowsAll, selections, squads, unread, myOrders] = await Promise.all([
    matchesOn ? listFixtures(db, { from: new Date().toISOString() }).catch(() => []) : Promise.resolve([]),
    teamOn ? listWindows(db).catch(() => []) : Promise.resolve([]),
    teamOn ? listMySelections(db, myPlayers).catch(() => []) : Promise.resolve([]),
    season ? listPlayerTeams(db, season.id, myPlayers).catch(() => []) : Promise.resolve([]),
    countUnreadNotifications(db).catch(() => 0),
    moduleOn(enabled, SELLING) ? listMyOrders(db, { playerIds: myPlayers }).catch(() => []) : Promise.resolve([]),
  ])

  // ── To do: availability (one item per unanswered match, or per request without matches) ──
  const nowMs = Date.now()
  const open = windowsAll.filter((w) => new Date(w.deadline).getTime() > nowMs)
  const asked = await listAsked(db, open.map((w) => w.id), myPlayers).catch(() => [])
  const availability: AvailabilityTodo[] = (await Promise.all(open
    // A request to some teams is shown only to those it asks: this member, or a child they answer for.
    .filter((w) => !w.team_ids || asked.some((r) => r.window_id === w.id))
    .sort((x, y) => x.deadline.localeCompare(y.deadline))
    .slice(0, 5)
    .map(async (w) => {
      const who = asked.filter((r) => r.window_id === w.id).map((r) => r.player_id)
      const ids = who.length ? who : session.playerId ? [session.playerId] : []
      if (!ids.length) return []
      const [answers, matches] = await Promise.all([getMyAvailability(db, w.id, ids).catch(() => []), listWindowMatches(db, w.id).catch(() => [])])
      return availabilityTodos({
        window: w, matches, answers, squads, timeZone: tz,
        people: new Map(ids.map((id) => [id, people.get(id) ?? null])),
      })
    }))).flat()

  // ── To do: selections to confirm, for matches still to come ──
  const upcomingById = new Map<string, TodoMatch>(upcoming.map((m) => [m.id, { id: m.id, match_date: m.match_date, team: { id: m.team?.id ?? '', name: m.team?.name ?? settings.short_name }, opponent: m.opponent }]))
  const toConfirm = selectionTodos(selections, upcomingById, people, tz)

  // ── To do: orders still to pay ──
  const unpaid = myOrders.filter((o) => o.status === 'pending_payment')

  // ── Your season: the member's next match (their team's, or one they were picked for) and whether they are in it ──
  const myTeams = new Set(squads.filter((r) => r.player_id === session.playerId).map((r) => r.team_id))
  const mySel = selections.filter((r) => r.player_id === session.playerId)
  const next = session.playerId ? upcoming.find((m) => myTeams.has(m.team?.id ?? '') || mySel.some((r) => r.match_id === m.id)) ?? null : null
  let nextSelection: SelectionState | null = null
  if (next && teamOn) {
    const announced = await getAnnouncedXi(db, next.id).catch(() => [])
    nextSelection = selectionState(announced.length, mySel.find((r) => r.match_id === next.id))
  }

  // Shown while the module is on, and a membership already held stays shown after it is switched off.
  const membership = session.playerId ? (await membershipStatus(db, [session.playerId]).catch(() => []))[0] ?? null : null

  // ── Staff: setup progress (coach/admin) and orders waiting (shop): both lead to an action ──
  let setupSteps: ReturnType<typeof getSetupSteps> = []
  if (isCoachRole) {
    const [players, teams, competitions, opponents, adminFacts, results, windows] = await Promise.all([
      listPlayersAdmin(db, { status: 'active' }), listTeams(db), listCompetitions(db), listOpponents(db),
      isAdminRole ? getSetupAdminFacts(db).catch(() => undefined) : Promise.resolve(undefined),
      listResults(db).catch(() => []), windowsAll.length ? Promise.resolve(windowsAll) : listWindows(db).catch(() => []),
    ])
    setupSteps = getSetupSteps({
      playerCount: players.length, seasonCount: seasons.length, teamCount: teams.length,
      competitionCount: competitions.filter((c) => c.is_active).length, opponentCount: opponents.length,
      matchCount: upcoming.length + results.length + liveMatches.length, windowCount: windows.length,
      matchesOn, scoringOn: moduleOn(enabled, 'scoring'), teamManagementOn: teamOn,
      people: (await getWords()).people, admin: adminFacts,
    }, { admin: isAdminRole, coach: isCoachRole })
  }
  const pendingOrderCount = isShopRole ? (await listOrdersAdmin(db, { status: 'pending_payment' }).catch(() => [])).length : 0

  const email = session.email ?? ''
  const fullName = myPlayer ? `${myPlayer.first_name} ${myPlayer.last_name}` : (email.split('@')[0] || '')
  const cardState = profileCardState({ playerId: session.playerId, playerActive: myPlayer ? myPlayer.is_active : null, hasPendingClaim: pendingClaim })

  return {
    session, settings, enabled, isAdminRole, isCoachRole, isScorerRole, isShopRole, hasStaffRole,
    firstName: fullName.split(' ')[0] || null, cardState, liveMatch: liveMatches[0]?.match ?? null, season,
    availability, toConfirm, unpaid, next, nextSelection, membership, unread, hasDependants: dependants.length > 0,
    setupSteps, setupDone: setupSteps.filter((s) => s.done).length, allSetupDone: isOnboarded(setupSteps), pendingOrderCount,
  }
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>
