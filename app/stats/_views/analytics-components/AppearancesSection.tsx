import AnalyticsBarChart from '@/components/analytics/charts/AnalyticsBarChart'
import type { AnalyticsState } from '../analytics-lib/useAnalytics'

export function AppearancesSection({ a }: { a: AnalyticsState }) {
  const { filteredMatches, playerUtilisation } = a
  return (
    <>
    {playerUtilisation.length > 0 && (
      <div className="analytics-section">
        <div className="section-header">
          <div className="section-title">Player Appearances</div>
          <div className="section-subtitle">
            Who plays most often? (out of {filteredMatches.length} matches)
          </div>
        </div>
        <div className="profile-panel">
          <div className="panel-header">
            <div className="panel-title">Appearances</div>
          </div>
          <AnalyticsBarChart
            items={playerUtilisation.map(p => ({
              label: p.name,
              value: p.count,
              sublabel: `(${p.pct}%)`,
            }))}
            maxVal={Math.max(...playerUtilisation.map(p => p.count), 1)}
          />
        </div>
      </div>
    )}
    </>
  )
}
