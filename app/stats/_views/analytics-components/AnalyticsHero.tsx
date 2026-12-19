import type { AnalyticsState } from '../analytics-lib/useAnalytics'

export function AnalyticsHero({ a }: { a: AnalyticsState }) {
  const {  } = a
  return (
      <div className="page-hero">
        <div className="container">
          <div className="section-label">Team Analytics</div>
          <h1>Analytics</h1>
          <p style={{ marginTop: 14, fontSize: 16, color: 'rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)))', fontFamily: 'Outfit,sans-serif' }}>
            Performance insights, trends, and team statistics.
          </p>
        </div>
      </div>
  )
}
