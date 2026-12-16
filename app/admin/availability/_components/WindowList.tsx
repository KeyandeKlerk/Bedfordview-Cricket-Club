import { WindowSkeleton } from './WindowSkeleton'
import { askedLabel } from './AudiencePicker'
import { WindowCard } from './WindowCard'
import type { AvailabilityState } from '../_lib/useAvailabilityWindows'

export function WindowList({ av }: { av: AvailabilityState }) {
  const { ro, teams, windows, setWindows, loading, setShowForm, loadFormMatches, activeWindows, pastWindows } = av
  return (
    <>
      {loading ? (
        <>
          <WindowSkeleton />
          <WindowSkeleton />
          <WindowSkeleton />
        </>
      ) : windows.length === 0 ? (
        <div className="av-empty">
          No availability windows yet.<br />
          <button
            onClick={() => { setShowForm(true); loadFormMatches() }}
            style={{ color: 'var(--blue-mid)', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', fontSize: 'inherit' }}
            {...ro}
          >
            Create your first window &rarr;
          </button>
        </div>
      ) : (
        <>
          {activeWindows.length > 0 && (
            <>
              <div className="av-group-header">
                <span className="av-group-label">Open</span>
                <div className="av-group-line" />
                <span className="badge badge-green">{activeWindows.length}</span>
              </div>
              {activeWindows.map(w => (
                <WindowCard
                  key={w.id}
                  window={w}
                  asked={askedLabel(w.team_ids, teams)}
                  onUpdate={updated => setWindows(prev => prev.map(x => x.id === updated.id ? updated : x))}
                  onDelete={id => setWindows(prev => prev.filter(x => x.id !== id))}
                />
              ))}
            </>
          )}
          {pastWindows.length > 0 && (
            <>
              <div className="av-group-header" style={{ marginTop: activeWindows.length > 0 ? 28 : 0 }}>
                <span className="av-group-label">Closed</span>
                <div className="av-group-line" />
                <span className="badge badge-muted">{pastWindows.length}</span>
              </div>
              {pastWindows.map(w => (
                <WindowCard
                  key={w.id}
                  window={w}
                  asked={askedLabel(w.team_ids, teams)}
                  onUpdate={updated => setWindows(prev => prev.map(x => x.id === updated.id ? updated : x))}
                  onDelete={id => setWindows(prev => prev.filter(x => x.id !== id))}
                />
              ))}
            </>
          )}
        </>
      )}
    </>
  )
}
