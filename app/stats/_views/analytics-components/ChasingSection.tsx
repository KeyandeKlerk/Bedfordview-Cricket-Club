import type { AnalyticsState } from '../analytics-lib/useAnalytics'

export function ChasingSection({ a }: { a: AnalyticsState }) {
  const { chasingDefending } = a
  return (
    <div className="analytics-section">
      <div className="section-header">
        <div className="section-title">Chasing vs Defending</div>
        <div className="section-subtitle">Win rate when batting first vs batting second</div>
      </div>
      <div className="an-cards-2">
        {[
          { label: 'Batting First (Defending)', data: chasingDefending.defending, icon: '\uD83C\uDFCF' },
          { label: 'Batting Second (Chasing)', data: chasingDefending.chasing, icon: '\uD83C\uDFAF' },
        ].map(({ label, data, icon }) => (
          <div key={label} className="profile-panel" style={{ marginBottom: 0 }}>
            <div className="panel-header">
              <div className="panel-title">{icon} {label}</div>
            </div>
            <div style={{ padding: '20px 22px' }}>
              <div style={{ display: 'flex', gap: 24, alignItems: 'flex-end', marginBottom: 16 }}>
                <div>
                  <div style={{ fontFamily: 'Syne,sans-serif', fontSize: 48, fontWeight: 800, color: 'rgb(var(--c-blue-bright))', lineHeight: 1 }}>
                    {data.winRate}%
                  </div>
                  <div style={{ fontFamily: 'Outfit,sans-serif', fontSize: 10, fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)))', marginTop: 6 }}>
                    Win Rate
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 4 }}>
                  <div style={{ fontFamily: 'Outfit,sans-serif', fontSize: 13, color: 'rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k)))' }}>
                    <span style={{ color: 'rgb(var(--c-green-bright))', fontFamily: 'Syne,sans-serif', fontWeight: 700 }}>{data.wins}</span> won / {data.total} played
                  </div>
                </div>
              </div>
              <div style={{ height: 8, background: 'rgba(37,99,235,0.1)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${data.winRate}%`, background: 'linear-gradient(90deg, #2563eb, rgb(var(--c-green-bright)))', borderRadius: 4 }} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
