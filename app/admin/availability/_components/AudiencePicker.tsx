import type { SquadRow } from '@/lib/db/squads'

type TeamName = { id: string; name: string }

/** Who a sent request went to. */
export function askedLabel(teamIds: string[] | null, teams: TeamName[]): string {
  if (teamIds === null) return 'Everyone'
  if (teamIds.length === 0) return 'Nobody: its teams were deleted'
  return teams.filter(t => teamIds.includes(t.id)).map(t => t.name).join(', ')
}

/** Everyone (null), or the squads of chosen teams. */
export function AudiencePicker({ teams, squads, value, onChange }: {
  teams: TeamName[]
  squads: SquadRow[]
  value: string[] | null
  onChange: (teamIds: string[] | null) => void
}) {
  const asked = new Set(squads.filter(s => value?.includes(s.team_id)).map(s => s.player_id)).size
  const row = { display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 14, cursor: 'pointer' } as const
  return (
    <fieldset style={{ border: 0, padding: 0, margin: '16px 0' }}>
      <legend style={{ fontSize: 12, color: 'var(--muted)', padding: 0 }}>Who to ask</legend>
      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
        <label style={row}><input type="radio" name="av-audience" checked={value === null} onChange={() => onChange(null)} />Everyone</label>
        <label style={row}><input type="radio" name="av-audience" checked={value !== null} onChange={() => onChange([])} />Chosen teams</label>
      </div>
      {value !== null && (
        <>
          {teams.map(t => (
            <label key={t.id} style={row}>
              <input type="checkbox" checked={value.includes(t.id)}
                onChange={() => onChange(value.includes(t.id) ? value.filter(x => x !== t.id) : [...value, t.id])} />
              {t.name}
            </label>
          ))}
          {value.length > 0 && (asked > 0
            ? <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 0' }}>{asked} {asked === 1 ? 'player' : 'players'} will be asked.</p>
            : <p role="alert" style={{ fontSize: 13, color: '#fbbf24', margin: '4px 0 0' }}>These teams have no squad for this season yet, so nobody will be asked. Add players under Squads first.</p>)}
        </>
      )}
    </fieldset>
  )
}
