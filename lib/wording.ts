// lib/wording.ts: the words a club or a school sees (club_settings.client_type). Server: getWords() in
// lib/wording-server.ts; client components: useWords(). Scorecards, teams and statistics always say "player".

export type ClientType = 'club' | 'school'

export interface Words {
  type: ClientType
  org: string
  Org: string
  /** The people it looks after, on staff screens and sign-up. */
  person: string
  Person: string
  people: string
  People: string
  /** The call to sign up, as a button. */
  join: string
  /** Sign-in and sign-up cross links. */
  joinLink: string
  haveAccount: string
  noAccount: string
  /** The everyday scoring mode (the other one is professional). */
  everydayScoring: string
  /** The match format that is not t20, odi, test or hundred. */
  formatLabel: string
}

const WORDS: Record<ClientType, Words> = {
  club: { type: 'club', org: 'club', Org: 'Club', person: 'player', Person: 'Player', people: 'players', People: 'Players', join: 'Join the Club',
    joinLink: 'Join the club', haveAccount: 'Already a member?', noAccount: 'Not a member yet?', everydayScoring: 'Club', formatLabel: 'club' },
  school: { type: 'school', org: 'school', Org: 'School', person: 'learner', Person: 'Learner', people: 'learners', People: 'Learners', join: 'Sign Up',
    joinLink: 'Sign up', haveAccount: 'Already have an account?', noAccount: 'No account yet?', everydayScoring: 'Standard', formatLabel: 'other' },
}

/** Anything but `school` (also a setting that could not be read) is a club. */
export function wordsFor(type: string | null | undefined): Words {
  return WORDS[type === 'school' ? 'school' : 'club']
}
