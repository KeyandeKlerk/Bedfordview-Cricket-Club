import type { Match } from '../_lib/types'
import { formatMatchDate } from '../_lib/format'

export function MatchPicker({
  matches,
  loading,
  selectedIds,
  onToggle,
}: {
  matches: Match[]
  loading: boolean
  selectedIds: Set<string>
  onToggle: (id: string) => void
}) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="av-match-picker-label">Linked matches</div>
      {loading ? (
        <div style={{ color: 'var(--muted)', fontSize: 12, padding: '8px 0' }}>Loading matches…</div>
      ) : matches.length === 0 ? (
        <div style={{ color: 'var(--muted)', fontSize: 12, padding: '8px 0' }}>No upcoming matches available to link.</div>
      ) : (
        matches.map(match => {
          const selected = selectedIds.has(match.id)
          const category = match.competition?.category
          return (
            <button
              type="button"
              role="checkbox"
              aria-checked={selected}
              key={match.id}
              className={`av-match-row${selected ? ' selected' : ''}`}
              onClick={() => onToggle(match.id)}
            >
              <span className="av-match-check">
                {selected && (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                )}
              </span>
              <span className="av-match-row-info">
                <span className="av-match-row-vs">vs {match.opponent?.canonical_name ?? 'Unknown'}</span>
                <span className="av-match-row-meta">
                  <span>{formatMatchDate(match.match_date)}</span>
                  {category && (
                    <span className={`badge ${category === 'senior' ? 'badge-blue' : 'badge-gold'}`} style={{ fontSize: 10 }}>
                      {category.charAt(0).toUpperCase() + category.slice(1)}
                    </span>
                  )}
                  {match.competition?.name && (
                    <span className="badge badge-muted" style={{ fontSize: 10 }}>{match.competition.name}</span>
                  )}
                </span>
              </span>
            </button>
          )
        })
      )}
    </div>
  )
}
