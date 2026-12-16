import type { Db } from './types'
import { moduleOn, SELLING } from '@/lib/modules'
import { getClubSettings, getEntitlements, hasFeature, listCompetitions, listEnabledModules, listOpponents, listSeasons, listTeams } from './club'
import { listPlayersAdmin, listRoles } from './people'
import { listSafeguardingOverview } from './safeguarding'
import { isClear } from '@/lib/safeguarding'
import { listFixtures, listResults } from './cricket'
import { listWindows } from './availability'
import type { SetupCheckData } from '@/lib/onboarding'

/**
 * Setup state for the onboarding checklist (P3-6). Admin-only facts (settings with bank details, role grants) are
 * read only for admins. First pages are enough: the steps only need "at least 11 / any".
 */
export async function getSetupCheckData(db: Db, viewer: { admin: boolean }): Promise<SetupCheckData> {
  const [players, seasons, teams, competitions, opponents, upcoming, results, windows, enabled, admin] = await Promise.all([
    listPlayersAdmin(db, { status: 'active' }),
    listSeasons(db),
    listTeams(db),
    listCompetitions(db),
    listOpponents(db),
    listFixtures(db, { from: '1970-01-01' }),
    listResults(db),
    listWindows(db),
    listEnabledModules(db).catch(() => null),
    viewer.admin ? getSetupAdminFacts(db) : Promise.resolve(undefined),
  ])
  return {
    playerCount: players.length,
    seasonCount: seasons.length,
    teamCount: teams.length,
    competitionCount: competitions.filter(c => c.is_active).length,
    opponentCount: opponents.length,
    matchCount: upcoming.length + results.length,
    windowCount: windows.length,
    matchesOn: moduleOn(enabled, 'matches'),
    scoringOn: moduleOn(enabled, 'scoring'),
    teamManagementOn: moduleOn(enabled, 'team_management'),
    admin,
  }
}

/** The admin-only part of the setup state (callers that already hold the other counts use this alone). */
export async function getSetupAdminFacts(db: Db): Promise<SetupCheckData['admin']> {
  const [settings, roles, ent] = await Promise.all([
    getClubSettings(db, { withBank: true }),
    listRoles(db),
    getEntitlements(db).catch(() => null),
  ])
  const juniorsOn = !ent || hasFeature(ent, 'juniors')
  const safeguardingOk = juniorsOn
    // A register that could not be read is not "done".
    ? await listSafeguardingOverview(db).then(r => r.every(s => isClear(s.status)), () => false)
    : true
  return {
    juniorsOn, safeguardingOk,
    logoSet: !!settings.logo_url,
    contactSet: !!settings.contact_email?.trim(),
    staffGrants: Math.max(0, roles.length - 1),
    shopOn: !ent || SELLING.some(k => hasFeature(ent, k)),
    bankSet: !!(settings.bank_account_number?.trim() && settings.bank_name?.trim()),
  }
}
