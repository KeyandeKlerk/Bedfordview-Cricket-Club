import type { PublicTeam } from '@/lib/db/club'

/** The teams to offer: those playing now, those with something in this list and the one a link chose; of one category unless `all`. */
export function teamOptions(teams: PublicTeam[], category: string, withMatches: ReadonlySet<string> = new Set(), linked = ''): PublicTeam[] {
  return teams.filter((t) => (category === 'all' || t.category === category) && (t.is_active || withMatches.has(t.id) || t.id === linked))
}

/** Narrow a public page to one team. Nothing to choose from = no filter, unless a link already chose one. */
export default function TeamFilter({ options, value, onChange }: { options: PublicTeam[]; value: string; onChange: (id: string) => void }) {
  if (options.length < 2 && !value) return null
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24, fontSize: 13, color: 'var(--muted)', maxWidth: 360 }}>
      Team
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)} style={{ flex: 1, minHeight: 44, fontSize: 16 }}>
        <option value="">All teams</option>
        {options.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
    </label>
  )
}
