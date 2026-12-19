import RunRateChart from '@/components/analytics/charts/RunRateChart'
import type { AnalyticsState } from '../analytics-lib/useAnalytics'

export function RunRateSection({ a }: { a: AnalyticsState }) {
  const { runRateByOver } = a
  return (
    <>
    {runRateByOver.some(d => d.avgRuns > 0) && (
      <div className="analytics-section">
        <div className="section-header">
          <div className="section-title">Run Rate by Over</div>
          <div className="section-subtitle">Average runs scored per over across all our batting innings</div>
        </div>
        <div className="profile-panel">
          <div className="panel-header">
            <div className="panel-title">Scoring Pattern</div>
          </div>
          <RunRateChart data={runRateByOver.filter(d => d.avgRuns > 0)} />
        </div>
      </div>
    )}
    </>
  )
}
