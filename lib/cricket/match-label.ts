/** What a match is part of: its league or cup, or a friendly. */
export function competitionLabel(m: { competition?: { name: string } | null }): string {
  return m.competition?.name ?? 'Friendly'
}

/** The age group a match is meant for: the competition's own limit, otherwise the team's. */
export function ageLimit(m: { competition?: { age_group: string | null } | null; team: { age_group: string | null } }): string | null {
  return m.competition?.age_group ?? m.team.age_group
}
