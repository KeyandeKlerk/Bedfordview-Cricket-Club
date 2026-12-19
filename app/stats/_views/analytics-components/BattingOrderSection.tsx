import type { AnalyticsState } from '../analytics-lib/useAnalytics'

export function BattingOrderSection({ a }: { a: AnalyticsState }) {
  const { club, battingOrderContrib } = a
  return (
    <div className="analytics-section">
      <div className="section-header">
        <div className="section-title">Batting Order Contribution</div>
        <div className="section-subtitle">Where do {club.shortName}&apos;s runs come from?</div>
      </div>
      <div className="profile-panel">
        <div className="panel-header">
          <div className="panel-title">Runs by Batting Tier</div>
        </div>
        <div style={{ padding: '20px 22px' }}>
          {/* Stacked bar */}
          <div style={{ display: 'flex', height: 32, borderRadius: 6, overflow: 'hidden', marginBottom: 16 }}>
            {battingOrderContrib.map(t => (
              <div
                key={t.label}
                title={`${t.label}: ${t.runs} runs (${t.pct}%)`}
                style={{ width: `${t.pct}%`, background: t.color, minWidth: t.pct > 0 ? 2 : 0 }}
              />
            ))}
          </div>
          {/* Legend */}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
            {battingOrderContrib.map(t => (
              <div key={t.label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ width: 10, height: 10, borderRadius: 2, background: t.color, flexShrink: 0 }} />
                <span style={{ fontFamily: 'Outfit,sans-serif', fontSize: 11, color: 'rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k)))' }}>{t.label}</span>
              </div>
            ))}
          </div>
          {/* Table */}
          <div className="table-scroll">
            <table className="season-table" style={{ fontSize: 12 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Tier</th>
                  <th>Inn</th>
                  <th>Runs</th>
                  <th>% of Total</th>
                  <th>Avg</th>
                </tr>
              </thead>
              <tbody>
                {battingOrderContrib.map(t => (
                  <tr key={t.label}>
                    <td style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: t.color, display: 'inline-block', flexShrink: 0 }} />
                      {t.label}
                    </td>
                    <td>{t.innings}</td>
                    <td><span className="key-val">{t.runs}</span></td>
                    <td>{t.pct}%</td>
                    <td>{t.avg}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
