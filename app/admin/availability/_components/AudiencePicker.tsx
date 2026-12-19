import type { SquadRow } from '@/lib/db/squads'

type TeamName = { id: string; name: string }

/** Who a sent request went to. */
export function askedLabel(teamIds: string[] | null, teams: TeamName[]): string {
  if (teamIds === null) return 'Everyone'
  if (teamIds.length === 0) return 'Nobody: its teams were deleted'
  return teams.filter(t => teamIds.includes(t.id)).map(t => t.name).join(', ')
}

/** Everyone (null), or the squads of chosen teams. */
export function AudiencePicker({ everyone = true, teams, squads, value, onChange }: {
  /** False for a coach limited to their own teams. */
  everyone?: boolean
  teams: TeamName[]
  /** Null until they are loaded. */
  squads: SquadRow[] | null
  value: string[] | null
  onChange: (teamIds: string[] | null) => void
}) {
  const count = (rows: SquadRow[]) => new Set(rows.map(s => s.player_id)).size
  const rows = (squads ?? []).filter(s => value?.includes(s.team_id))
  const asked = count(rows)
  const unreachable = count(rows.filter(s => !s.reachable))
  const row = { display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 14, cursor: 'pointer' } as const
  return (
    <fieldset style={{ border: 0, padding: 0, margin: '16px 0' }}>
      <legend style={{ fontSize: 12, color: 'var(--muted)', padding: 0 }}>Who to ask</legend>
      {everyone && <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
        <label style={row}><input type="radio" name="av-audience" checked={value === null} onChange={() => onChange(null)} />Everyone</label>
        <label style={row}><input type="radio" name="av-audience" checked={value !== null} onChange={() => onChange([])} />Chosen teams</label>
      </div>}
      {value !== null && (
        <>
          {teams.map(t => (
            <label key={t.id} style={row}>
              <input type="checkbox" checked={value.includes(t.id)}
                onChange={() => onChange(value.includes(t.id) ? value.filter(x => x !== t.id) : [...value, t.id])} />
              {t.name}
            </label>
          ))}
          {squads && value.length > 0 && (asked > 0
            ? <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 0' }}>{asked} {asked === 1 ? 'player' : 'players'} will be asked.{unreachable > 0 && ` ${unreachable} of them ${unreachable === 1 ? 'has' : 'have'} no login or guardian, so will not get it.`}</p>
            : <p role="alert" style={{ fontSize: 13, color: 'rgb(var(--c-amber))', margin: '4px 0 0' }}>These teams have no squad for this season yet, so nobody will be asked. Add players under Squads first.</p>)}
        </>
      )}
    </fieldset>
  )
}
