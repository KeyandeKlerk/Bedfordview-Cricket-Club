
import type { AvailabilityState } from '../_lib/useAvailabilityWindows'

export function AvailabilityHero({ av }: { av: AvailabilityState }) {
  const { ro, showForm, setShowForm, setFormError, setFormSelectedMatchIds, loadFormMatches } = av
  return (
    <div className="av-hero">
      <div className="container">
        <div className="av-hero-inner">
          <div>
            <div className="av-eyebrow">Admin</div>
            <div className="av-title">Availability Windows</div>
          </div>
          <button
            className="btn btn-primary"
            {...(showForm ? {} : ro)}
            onClick={() => {
              const opening = !showForm
              setShowForm(s => !s)
              setFormError(null)
              if (opening) { setFormSelectedMatchIds(new Set()); loadFormMatches() }
            }}
          >
            {showForm ? '✕ Cancel' : '+ New Window'}
          </button>
        </div>
      </div>
    </div>
  )
}
