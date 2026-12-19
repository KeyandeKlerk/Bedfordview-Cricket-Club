import ResultsTrajectory from '@/components/analytics/charts/ResultsTrajectory'
import type { AnalyticsState } from '../analytics-lib/useAnalytics'

export function ResultsSection({ a }: { a: AnalyticsState }) {
  const { results, wins, losses, ties, winRate } = a
  return (
    <div className="analytics-section">
      <div className="section-header">
        <div className="section-title">Season Results</div>
        <div className="section-subtitle">Match-by-match record and cumulative performance</div>
      </div>

      <div className="an-cards">
        <div className="an-card">
          <div className="an-val green">{wins}</div>
          <div className="an-lbl">Wins</div>
        </div>
        <div className="an-card">
          <div className="an-val red">{losses}</div>
          <div className="an-lbl">Losses</div>
        </div>
        <div className="an-card">
          <div className="an-val">{ties}</div>
          <div className="an-lbl">Ties / NR</div>
        </div>
        <div className="an-card">
          <div className="an-val sky">{winRate}%</div>
          <div className="an-lbl">Win Rate</div>
        </div>
      </div>

      <div className="profile-panel">
        <div className="panel-header">
          <div className="panel-title">Match Results</div>
        </div>
        <div className="result-strip">
          {results.map((r, i) => (
            <div
              key={i}
              className={`result-chip ${r.isWin ? 'win' : r.isTie ? 'tie' : 'loss'}`}
              title={`${r.dateStr} vs ${r.opponentName} \u2014 ${r.result_text}`}
            >
              <div className="result-chip-wl">{r.isWin ? 'W' : r.isTie ? 'T' : 'L'}</div>
              <div className="result-chip-opp">{(r.opponentName ?? '').slice(0, 10)}</div>
              <div className="result-chip-date">{r.dateStr}</div>
            </div>
          ))}
        </div>
        {results.length >= 2 && (
          <div style={{ borderTop: '1px solid rgb(var(--c-blue-mid) / 0.08)' }}>
            <ResultsTrajectory results={results} />
          </div>
        )}
      </div>
    </div>
  )
}
