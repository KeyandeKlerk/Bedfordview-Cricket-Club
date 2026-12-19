import type { AnalyticsState } from '../analytics-lib/useAnalytics'

export function HeadToHeadSection({ a }: { a: AnalyticsState }) {
  const { club, headToHead } = a
  return (
    <>
    {headToHead.length > 0 && (
      <div className="analytics-section">
        <div className="section-header">
          <div className="section-title">Head-to-Head Records</div>
          <div className="section-subtitle">{club.shortName} performance against each opponent</div>
        </div>
        <div className="profile-panel">
          <div className="panel-header">
            <div className="panel-title">vs Opponents</div>
          </div>
          <div className="table-scroll">
            <table className="season-table">
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Opponent</th>
                  <th>P</th>
                  <th>W</th>
                  <th>L</th>
                  <th>Win %</th>
                  <th style={{ textAlign: 'left' }}>Last Result</th>
                </tr>
              </thead>
              <tbody>
                {headToHead.map((h, i) => (
                  <tr key={i}>
                    <td style={{ textAlign: 'left' }}>{h.name}</td>
                    <td>{h.matches}</td>
                    <td style={{ color: 'rgb(var(--c-green-bright))' }}>{h.wins}</td>
                    <td style={{ color: 'rgb(var(--c-red-bright))' }}>{h.matches - h.wins}</td>
                    <td>
                      <span className="key-val" style={{ color: h.winRate >= 50 ? 'rgb(var(--c-green-bright))' : 'rgb(var(--c-red-bright))' }}>
                        {h.winRate}%
                      </span>
                    </td>
                    <td style={{ textAlign: 'left', color: 'rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)))', fontSize: 11, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {h.lastResult || '\u2014'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    )}
    </>
  )
}
