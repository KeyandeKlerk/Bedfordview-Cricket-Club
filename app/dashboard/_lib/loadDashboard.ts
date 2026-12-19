import { redirect } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import { getSession, hasCapability } from '@/lib/db/session'
import { getMyPlayer, hasPendingClaim, listPlayersAdmin } from '@/lib/db/people'
import { listFixtures, listLiveMatches, listResults } from '@/lib/db/cricket'
import { answerSummary, askedMatches } from '@/lib/availability-asked'
import { listAsked, listPlayerTeams } from '@/lib/db/squads'
import { getMyAvailability, listWindowMatches, listWindows, membershipStatus } from '@/lib/db/availability'
import { getClubSettings, getEntitlements, listCompetitions, listOpponents, listSeasons, listTeams } from '@/lib/db/club'
import { listOrdersAdmin } from '@/lib/db/commerce'
import { getSetupSteps, isOnboarded } from '@/lib/onboarding'
import { getSetupAdminFacts } from '@/lib/db/setup'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { getWords } from '@/lib/wording-server'
import { shopOrdersToManage } from '@/lib/auth/nav-sections'
import { profileCardState } from '@/lib/profile-state'
export async function loadDashboard() {
  const db = await createServerDb()
  const session = await getSession(db)
  if (!session.userId) redirect('/login')

  const isAdminRole   = hasCapability(session, 'admin')
  const isCoachRole   = hasCapability(session, 'coach')
  const isScorerRole  = hasCapability(session, 'scorer')
  const isShopRole    = hasCapability(session, 'shop')
  const hasToolsPanel = (session.capabilities.includes('scorer') || session.capabilities.includes('coach')) && !isAdminRole

  const [settings, ent, upcomingAll, liveMatches, recentAll, allWindows, myPlayer, pendingClaim, enabled] = await Promise.all([
    getClubSettings(db),
    getEntitlements(db).catch(() => null),
    listFixtures(db),
    listLiveMatches(db),
    listResults(db),
    listWindows(db),
    session.playerId ? getMyPlayer(db, session.userId) : Promise.resolve(null),
    session.playerId ? Promise.resolve(false) : hasPendingClaim(db, session.userId),
    getEnabledModules(),
  ])
  const hasOrders = await shopOrdersToManage(db, session.capabilities, enabled)

  // Only fetch setup data for roles that see the setup card
  const [players, seasons, teams, competitions, opponents, adminFacts] = isCoachRole
    ? await Promise.all([
        listPlayersAdmin(db, { status: 'active' }), listSeasons(db), listTeams(db), listCompetitions(db), listOpponents(db),
        isAdminRole ? getSetupAdminFacts(db).catch(() => undefined) : Promise.resolve(undefined),
      ])
    : [[], [], [], [], [], undefined]
  const setupSteps = getSetupSteps({
    playerCount: players.length,
    seasonCount: seasons.length,
    teamCount: teams.length,
    competitionCount: competitions.filter(c => c.is_active).length,
    opponentCount: opponents.length,
    matchCount: upcomingAll.length + recentAll.length + liveMatches.length,
    windowCount: allWindows.length,
    matchesOn: moduleOn(enabled, 'matches'),
    scoringOn: moduleOn(enabled, 'scoring'),
    teamManagementOn: moduleOn(enabled, 'team_management'),
    people: (await getWords()).people,
    admin: adminFacts,
  }, { admin: isAdminRole, coach: isCoachRole })
  const setupDone = setupSteps.filter(s => s.done).length
  const allSetupDone = isOnboarded(setupSteps)

  const liveMatch = liveMatches[0]?.match
  const upcoming  = upcomingAll.slice(0, 3)
  const recent    = recentAll.slice(0, 3)

  const email = session.email ?? ''
  const fullName = myPlayer ? `${myPlayer.first_name} ${myPlayer.last_name}` : (email.split('@')[0] || 'Member')
  const firstName = fullName.split(' ')[0]
  const initials  = fullName.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
  const roleLabel = session.capabilities.length ? session.capabilities.join(' · ') : 'member'
  const cardState = profileCardState({
    playerId: session.playerId,
    playerActive: myPlayer ? myPlayer.is_active : null,
    hasPendingClaim: pendingClaim,
  })

  // Membership status for the linked player
  const membership = session.playerId ? (await membershipStatus(db, [session.playerId]))[0] ?? null : null

  // Pending order count for shop badge
  const pendingOrderCount = isShopRole ? (await listOrdersAdmin(db, { status: 'pending_payment' })).length : 0

  // Open availability windows + this player's responses
  const nowMs = Date.now()
  const openWindows = (moduleOn(enabled, 'team_management') ? allWindows : []).filter(w => new Date(w.deadline).getTime() > nowMs)
  // A request to some teams is shown only to those it asks: this player, or a child they answer for.
  const myPlayers = [...(session.playerId ? [session.playerId] : []), ...session.dependantIds]
  const asked = await listAsked(db, openWindows.map(w => w.id), myPlayers)
  const windows = openWindows
    .filter(w => !w.team_ids || asked.some(r => r.window_id === w.id))
    .sort((x, y) => x.deadline.localeCompare(y.deadline))
    .slice(0, 5)
  // Per window, over everyone this member answers for: the answer when it is the same throughout, 'mixed' when it
  // differs, 'partial' when only some are given; absent when nothing is answered.
  const responseMap: Record<string, string> = {}
  await Promise.all(windows.map(async w => {
    const who = asked.filter(r => r.window_id === w.id).map(r => r.player_id)
    const people = who.length ? who : session.playerId ? [session.playerId] : []
    if (!people.length) return
    const [rows, all, squads] = await Promise.all([
      getMyAvailability(db, w.id, people).catch(() => []),
      listWindowMatches(db, w.id).catch(() => []),
      w.team_ids ? listPlayerTeams(db, w.season_id, people).catch(() => []) : [],
    ])
    const summary = answerSummary(people.flatMap(id => {
      const ms = askedMatches(all, w.team_ids, new Set(squads.filter(r => r.player_id === id).map(r => r.team_id)))
      const mine = rows.filter(r => r.player_id === id)
      const whole = mine.find(r => r.match_id == null)?.status
      return ms.length ? ms.map(m => mine.find(r => r.match_id === m.id)?.status ?? whole) : [whole]
    }))
    if (summary) responseMap[w.id] = summary
  }))

  const tod = (() => { const h = new Date().getHours(); return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening' })()
  const todayStr = new Date().toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  return {
    db, session, isAdminRole, isCoachRole, isScorerRole, isShopRole, hasToolsPanel, settings, ent, upcomingAll, liveMatches, recentAll, allWindows, myPlayer, pendingClaim, enabled, hasOrders, players, seasons, adminFacts, setupSteps, setupDone, allSetupDone, liveMatch, upcoming, recent, email, fullName, firstName, initials, roleLabel, cardState, membership, pendingOrderCount, nowMs, windows, responseMap, tod, todayStr
  }
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>
