import type { AnalyticsState } from '../analytics-lib/useAnalytics'

export function AnalyticsFilters({ a }: { a: AnalyticsState }) {
  const { selectedSeasonId, setSelectedSeasonId, selectedCompetitionId, setSelectedCompetitionId, seasons, competitions } = a
  return (
        <div className="stats-filters" style={{ marginBottom: 32, marginTop: 0 }}>
          <div className="stats-filter-row">
            <span className="filter-label">Season</span>
            <button
              className={`season-tab${selectedSeasonId === 'career' ? ' active' : ''}`}
              onClick={() => setSelectedSeasonId('career')}
            >
              All Time
            </button>
            {seasons.map((s: any) => (
              <button
                key={s.id}
                className={`season-tab${selectedSeasonId === s.id ? ' active' : ''}`}
                onClick={() => setSelectedSeasonId(s.id)}
              >
                {s.name}{s.is_active ? ' \u2605' : ''}
              </button>
            ))}
          </div>
          {competitions.length > 0 && (
            <div className="stats-filter-row">
              <span className="filter-label">League</span>
              <button
                className={`season-tab${selectedCompetitionId === 'all' ? ' active' : ''}`}
                onClick={() => setSelectedCompetitionId('all')}
              >
                All Leagues
              </button>
              {competitions.map((c: any) => (
                <button
                  key={c.id}
                  className={`season-tab${selectedCompetitionId === c.id ? ' active' : ''}`}
                  onClick={() => setSelectedCompetitionId(c.id)}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </div>
  )
}
