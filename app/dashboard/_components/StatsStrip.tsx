import { moduleOn } from '@/lib/modules'
import type { DashboardData } from '../_lib/loadDashboard'

export function StatsStrip({ d }: { d: DashboardData }) {
  const { upcomingAll, recentAll, liveMatch, enabled } = d
  if (!moduleOn(enabled, 'matches')) return null
  return (
      <section className="db-stats-strip container">
        <div className="db-stats-grid">
          <div className="db-stat-card">
            <div className="db-stat-num">{upcomingAll.length}</div>
            <div className="db-stat-label">Upcoming</div>
          </div>
          <div className="db-stat-card">
            <div className="db-stat-num">{recentAll.length}</div>
            <div className="db-stat-label">Recent</div>
          </div>
          {moduleOn(enabled, 'scoring') && <div className="db-stat-card">
            <div className={`db-stat-num${liveMatch ? ' live-num' : ''}`}>{liveMatch ? 1 : 0}</div>
            <div className="db-stat-label">Live Now</div>
          </div>}
        </div>
      </section>
  )
}
