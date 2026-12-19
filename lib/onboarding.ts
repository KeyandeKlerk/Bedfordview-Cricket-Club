// lib/onboarding.ts — the new-club checklist (P3-6), driven by real setup state.

/** Who can act on a step: admin steps link to admin-only sections, coach steps to coach sections. */
export type SetupAudience = 'admin' | 'coach'

export interface SetupCheckData {
  playerCount: number
  seasonCount: number
  /** Teams (a fixture needs one). */
  teamCount: number
  /** Active competitions. */
  competitionCount: number
  opponentCount: number
  matchCount: number
  windowCount: number
  /** False when the club has no fixtures (no season, team, opponent, player or fixture step). */
  matchesOn?: boolean
  /** False when matches are not scored here. */
  scoringOn?: boolean
  /** False when the club has no availability and selection (the window step is then not shown). */
  teamManagementOn?: boolean
  /** What this client calls its people ("learners" at a school). */
  people?: string
  /** Admin-only facts; undefined when the viewer can't read them (the steps are then not shown). */
  admin?: {
    logoSet: boolean
    contactSet: boolean
    /** Role grants beyond the first admin (coaches, scorers, shop staff, other admins). */
    staffGrants: number
    shopOn: boolean
    bankSet: boolean
    /** The juniors feature is on (the safeguarding step only shows then). */
    juniorsOn?: boolean
    /** No coach or volunteer has a missing or expired safeguarding check. */
    safeguardingOk?: boolean
  }
}

export interface SetupStep {
  key: string
  label: string
  desc: string
  href: string
  done: boolean
  audience: SetupAudience
}

export function getSetupSteps(data: SetupCheckData, viewer: { admin: boolean; coach: boolean } = { admin: true, coach: true }): SetupStep[] {
  const a = data.admin
  const steps: SetupStep[] = []
  const matchesOn = data.matchesOn !== false
  if (viewer.admin && a) {
    steps.push(
      { key: 'branding', label: 'Add your logo and colours', desc: 'Upload a logo and set your colours in settings.',
        href: '/admin/settings', done: a.logoSet, audience: 'admin' },
      { key: 'contact', label: 'Add a contact email', desc: 'Shown on the contact page and used for enquiries.',
        href: '/admin/settings', done: a.contactSet, audience: 'admin' },
      { key: 'staff', label: matchesOn ? 'Invite coaches and scorers' : 'Invite your helpers',
        desc: matchesOn ? 'Give your coaches, scorers and shop staff their access.' : 'Give the people who help you run the site their access.',
        href: '/admin/users', done: a.staffGrants > 0, audience: 'admin' },
    )
    if (a.shopOn) {
      steps.push({ key: 'bank', label: 'Add bank details for EFT', desc: 'Shop and membership orders show these for payment.',
        href: '/admin/settings', done: a.bankSet, audience: 'admin' })
    }
  }
  if (viewer.admin && a?.juniorsOn) {
    steps.push({ key: 'safeguarding', label: 'Record safeguarding checks', desc: 'Police clearance, NRSO and Child Protection Register checks for everyone who coaches juniors.',
      href: '/admin/safeguarding', done: !!a.safeguardingOk, audience: 'admin' })
  }
  if (viewer.admin && matchesOn) {
    steps.push(
      { key: 'season', label: 'Create a season', desc: data.scoringOn === false ? 'Seasons group your matches.' : 'Seasons group matches and power career statistics.',
        href: '/admin/seasons', done: data.seasonCount > 0, audience: 'admin' },
      { key: 'team', label: 'Add your teams', desc: 'The sides you put out; every fixture belongs to one.',
        href: '/admin/teams', done: data.teamCount > 0, audience: 'admin' },
      { key: 'competition', label: 'Add your competitions', desc: 'The leagues and cups you play in. A friendly needs none.',
        href: '/admin/competitions', done: data.competitionCount > 0 || data.matchCount > 0, audience: 'admin' },
      { key: 'opponent', label: 'Add opponents', desc: 'The sides you play against; every fixture needs one.',
        href: '/admin/opponents', done: data.opponentCount > 0, audience: 'admin' },
    )
  }
  if ((viewer.coach || viewer.admin) && matchesOn) {
    steps.push(
      { key: 'players', label: `Add ${data.people ?? 'players'}`, desc: 'Add your squad (at least 11 for a full XI).',
        href: '/admin/players', done: data.playerCount >= 11, audience: 'coach' },
      { key: 'fixture', label: 'Create your first fixture', desc: data.scoringOn === false ? 'Schedule a match so everyone can see it.' : 'Schedule a match so it can be scored.',
        href: '/admin/matches/new', done: data.matchCount > 0, audience: 'coach' },
    )
    if (data.teamManagementOn !== false) {
      steps.push({ key: 'availability', label: 'Open an availability window', desc: 'Collect player availability before selecting your XI.',
        href: '/admin/availability', done: data.windowCount > 0, audience: 'coach' })
    }
  }
  return steps
}

export function isOnboarded(steps: SetupStep[]): boolean {
  return steps.every(s => s.done)
}
