import { labelDismissal } from '@/lib/stats/formatters'
import CSSBarChart from '@/components/stats/charts/CSSBarChart'
import WagonWheel from '@/components/analytics/charts/WagonWheel'
import LengthHeatmap from '@/components/analytics/charts/LengthHeatmap'
import ShotTypeBreakdown from '@/components/analytics/charts/ShotTypeBreakdown'
import QualityScorePanel from '@/components/analytics/charts/QualityScorePanel'
import type { ProfileState } from '../_lib/usePlayerProfile'

export function AdvancedTab({ p }: { p: ProfileState }) {
  const { batBalls, dismissalRows, wave4Loaded, scoringIntentRow } = p
  return (
      <>
        {!wave4Loaded ? (
          <div className="empty-profile">Loading advanced data…</div>
        ) : (
          <>
            {/* Scoring Intent */}
            {scoringIntentRow && (() => {
              const si = scoringIntentRow
              const total = (si.dots ?? 0) + (si.singles ?? 0) + (si.twos ?? 0) + (si.threes ?? 0) + (si.fours ?? 0) + (si.sixes ?? 0)
              if (total === 0) return null
              const pct = (n: number) => total > 0 ? ((n / total) * 100).toFixed(1) : '0'
              const segments: Array<{ label: string; value: number; color: string }> = [
                { label: 'Dots', value: si.dots ?? 0, color: 'var(--muted)' },
                { label: '1s', value: si.singles ?? 0, color: 'rgb(var(--c-blue-mid))' },
                { label: '2s', value: si.twos ?? 0, color: '#0ea5e9' },
                { label: '3s', value: si.threes ?? 0, color: 'rgb(var(--c-cyan))' },
                { label: '4s', value: si.fours ?? 0, color: 'rgb(var(--c-gold))' },
                { label: '6s', value: si.sixes ?? 0, color: 'rgb(var(--c-green))' },
              ].filter(s => s.value > 0)
              return (
                <div className="profile-panel">
                  <div className="panel-header"><div className="panel-title">Scoring Intent</div></div>
                  <div style={{ display: 'flex', height: 28, borderRadius: 4, overflow: 'hidden', marginBottom: 12 }}>
                    {segments.map(s => (
                      <div
                        key={s.label}
                        style={{ flex: s.value, background: s.color, transition: 'flex 0.3s' }}
                        title={`${s.label}: ${pct(s.value)}%`}
                      />
                    ))}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px' }}>
                    {segments.map(s => (
                      <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                        <div style={{ width: 10, height: 10, borderRadius: 2, background: s.color }} />
                        <span style={{ color: 'var(--muted)' }}>{s.label}</span>
                        <span style={{ color: 'var(--text)', fontWeight: 700 }}>{pct(s.value)}%</span>
                        <span style={{ color: 'var(--dim)' }}>({s.value})</span>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })()}

            {/* Dismissal Analysis */}
            {dismissalRows.length > 0 && (
              <div className="profile-panel">
                <div className="panel-header"><div className="panel-title">How Out</div></div>
                <CSSBarChart
                  items={dismissalRows.map((r: any) => ({ label: labelDismissal(r.dismissal_type), value: r.dismissal_count }))}
                  maxVal={Math.max(...dismissalRows.map((r: any) => r.dismissal_count), 1)}
                />
              </div>
            )}

            {/* Professional Data — Tier 2 batting analytics */}
            {batBalls.some((b: any) => b.wagon_x != null || b.pitch_length != null || b.shot_type != null || b.execution_quality != null) && (
              <>
                <div className="profile-panel">
                  <div className="panel-header"><div className="panel-title">Wagon Wheel</div></div>
                  <WagonWheel balls={batBalls} size={260} />
                </div>
                <div className="profile-panel">
                  <div className="panel-header"><div className="panel-title">Pitch Map (as Batter)</div></div>
                  <LengthHeatmap balls={batBalls} />
                </div>
                {batBalls.some((b: any) => b.shot_type != null) && (
                  <div className="profile-panel">
                    <div className="panel-header"><div className="panel-title">Shot Types</div></div>
                    <ShotTypeBreakdown balls={batBalls} />
                  </div>
                )}
                {batBalls.some((b: any) => b.execution_quality != null || b.decision_quality != null) && (
                  <div className="profile-panel">
                    <div className="panel-header"><div className="panel-title">Quality Scores</div></div>
                    <QualityScorePanel balls={batBalls} />
                  </div>
                )}
              </>
            )}

            {!scoringIntentRow && dismissalRows.length === 0 && !batBalls.some((b: any) => b.wagon_x != null) && (
              <div className="empty-profile">Advanced data isn&apos;t available for this player.</div>
            )}
          </>
        )}
      </>
  )
}
