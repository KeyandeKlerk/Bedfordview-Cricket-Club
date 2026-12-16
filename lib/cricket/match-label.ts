/** What a match is part of: its league or cup, or a friendly. */
export function competitionLabel(m: { competition?: { name: string } | null }): string {
  return m.competition?.name ?? 'Friendly'
}

const same = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()

/** Which of the club's teams is playing, and in what. A team still named after its competition is said once. */
export function matchLabel(m: { team: { name: string }; competition?: { name: string } | null }): string {
  const competition = competitionLabel(m)
  return same(m.team.name, competition) ? competition.trim() : `${m.team.name} · ${competition}`
}

/** The age group a match is meant for: the competition's own limit, otherwise the team's. */
export function ageLimit(m: { competition?: { age_group: string | null } | null; team: { age_group: string | null } }): string | null {
  return m.competition?.age_group ?? m.team.age_group
}
