import type { AnalyticsState } from '../analytics-lib/useAnalytics'

export function OpeningSection({ a }: { a: AnalyticsState }) {
  const { openingPartnerships } = a
  return (
    <>
    {openingPartnerships.length > 0 && (
      <div className="analytics-section">
        <div className="section-header">
          <div className="section-title">Opening Partnerships</div>
          <div className="section-subtitle">Combined run contribution from openers</div>
        </div>
        <div className="profile-panel">
          <div className="panel-header">
            <div className="panel-title">Opener Pairs</div>
          </div>
          <div className="table-scroll">
            <table className="season-table">
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Pair</th>
                  <th>Inn Together</th>
                  <th>Avg Combined</th>
                  <th>Best Combined</th>
                </tr>
              </thead>
              <tbody>
                {openingPartnerships.map((p, i) => (
                  <tr key={i}>
                    <td style={{ textAlign: 'left' }}>
                      <div style={{ fontFamily: 'Syne,sans-serif', fontWeight: 700, fontSize: 12, color: 'rgb(var(--c-ink))' }}>{p.p1}</div>
                      <div style={{ fontFamily: 'Outfit,sans-serif', fontSize: 11, color: 'rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k)))' }}>&amp; {p.p2}</div>
                    </td>
                    <td>{p.innings}</td>
                    <td><span className="key-val">{p.avg}</span></td>
                    <td>{p.best}</td>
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
