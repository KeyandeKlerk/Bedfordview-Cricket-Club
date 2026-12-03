
import type { DetailState } from '../_lib/useAvailabilityDetail'

export function SummaryBar({ av }: { av: DetailState }) {
  const { loading, counts } = av
  return (
    <>
      {loading ? (
        <div className="avd-summary" style={{ paddingTop: 18 }}>
          {[1,2,3,4].map(i => (
            <div key={i} style={{ height: 44, flex: 1, minWidth: 90, background: 'rgba(59,130,246,0.05)', borderRadius: 10 }} />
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
