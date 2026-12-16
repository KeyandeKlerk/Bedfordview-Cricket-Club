
import { formatMatchDate } from '../_lib/format'
import type { DetailState } from '../_lib/useAvailabilityDetail'

export function SummaryBar({ av }: { av: DetailState }) {
  const { loading, counts, matches, shownMatch, setPickedMatchId } = av
  return (
    <>
      {!loading && matches.length > 1 && (
        <div role="tablist" aria-label="Show responses for match" className="avd-match-tabs" style={{ paddingTop: 18 }}>
          {matches.map(m => (
            <button
              key={m.id}
              role="tab"
              type="button"
              aria-selected={shownMatch?.id === m.id}
              className={`avd-match-tab${shownMatch?.id === m.id ? ' active' : ''}`}
              onClick={() => setPickedMatchId(m.id)}
            >
              <span>{formatMatchDate(m.match_date)}</span>
              <span className="avd-match-tab-sub">vs {m.opponent?.canonical_name ?? 'Unknown'}</span>
            </button>
          ))}
        </div>
      )}
      {!loading && shownMatch && matches.length === 1 && (
        <div className="avd-player-sub" style={{ paddingTop: 18 }}>
          For {formatMatchDate(shownMatch.match_date)} vs {shownMatch.opponent?.canonical_name ?? 'Unknown'}
        </div>
      )}

      {loading ? (
        <div className="avd-summary" style={{ paddingTop: 18 }}>
          {[1,2,3,4].map(i => (
            <div key={i} style={{ height: 44, flex: 1, minWidth: 90, background: 'rgb(var(--c-blue-mid) / 0.05)', borderRadius: 10 }} />
          ))}
        </div>
      ) : (
        <div className="avd-summary" style={{ paddingTop: 18 }}>
          <div className="avd-chip available">
            <span className="avd-chip-count">{counts.available}</span>
            <span className="avd-chip-label">available</span>
          </div>
          <div className="avd-chip unavailable">
            <span className="avd-chip-count">{counts.unavailable}</span>
            <span className="avd-chip-label">unavailable</span>
          </div>
          <div className="avd-chip tentative">
            <span className="avd-chip-count">{counts.tentative}</span>
            <span className="avd-chip-label">tentative</span>
          </div>
          <div className="avd-chip no_response">
            <span className="avd-chip-count">{counts.no_response}</span>
            <span className="avd-chip-label">no response</span>
          </div>
        </div>
      )}
    </>
  )
}
