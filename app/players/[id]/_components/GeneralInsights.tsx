import { InfoTooltip } from '@/components/InfoTooltip'
import { useModules } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import type { ProfileState } from '../_lib/usePlayerProfile'

export function GeneralInsights({ p }: { p: ProfileState }) {
  const { reliabilityData, careerBat, careerBowl, careerField, playerImpactScore, reliabilityIndex, matchInfluenceScore } = p
  const reliabilityOn = moduleOn(useModules(), 'team_management')
  if (!(playerImpactScore || (reliabilityOn && reliabilityIndex) || matchInfluenceScore)) return null
  return (
      <div className="insights-panel">
        <div className="insights-header">
          <span className="insights-title">Player Insights</span>
        </div>
        <div className="insights-metrics">
          {/* Player Impact Score */}
          <div className="insights-metric">
            <div className="insights-metric-label">
              Player Impact Score
              <InfoTooltip text="Per-match composite: batting runs × 0.4 + wickets×10 × 0.4 + dismissals×5 × 0.2." />
            </div>
            <div className="insights-metric-val">{playerImpactScore ?? '—'}</div>
            <div className="insights-sub-chips">
              {careerBat && (
                <span className="insights-sub-chip">
                  <span>Bat</span>
                  <span className="insights-sub-chip-val">
                    {(Number(careerBat.total_runs) / Math.max(Number(careerBat.matches), 1)).toFixed(1)}
                  </span>
                </span>
              )}
              {careerBowl && (
                <span className="insights-sub-chip">
                  <span>Bowl</span>
                  <span className="insights-sub-chip-val">
                    {((Number(careerBowl.wickets) * 10) / Math.max(Number(careerBowl.matches), 1)).toFixed(1)}
                  </span>
                </span>
              )}
              {careerField && (
                <span className="insights-sub-chip">
                  <span>Field</span>
                  <span className="insights-sub-chip-val">
                    {((Number(careerField.total_dismissals) * 5) / Math.max(Number(careerField.matches), 1)).toFixed(1)}
                  </span>
                </span>
              )}
            </div>
          </div>
          {/* Reliability Index (availability and selection) */}
          {reliabilityOn && (
            <div className="insights-metric">
              <div className="insights-metric-label">
                Reliability Index
                <InfoTooltip text="Availability rate × commitment rate × batting consistency (1 − σ/μ)." />
              </div>
              <div className={`insights-metric-val${reliabilityIndex != null ? ' blue' : ''}`}>
                {reliabilityIndex != null ? `${reliabilityIndex}%` : '—'}
              </div>
              {reliabilityData?.length ? (() => {
                const totalSel = reliabilityData.reduce((s: number, r: any) => s + Number(r.times_selected ?? 0), 0)
                const wFn = (r: any) => Number(r.times_selected ?? 0) || 1
                const sumW = totalSel || reliabilityData.length
                const avgAvail = reliabilityData.reduce((s: number, r: any) => s + Number(r.availability_rate ?? 0) * wFn(r), 0) / sumW
                const avgCommit = reliabilityData.reduce((s: number, r: any) => s + Math.max(0, Number(r.commitment_rate ?? 0)) * wFn(r), 0) / sumW
                return (
                  <div className="insights-sub-chips">
                    <span className="insights-sub-chip">
                      <span>Avail</span>
                      <span className="insights-sub-chip-val">{avgAvail.toFixed(0)}%</span>
                    </span>
                    <span className="insights-sub-chip">
                      <span>Commit</span>
                      <span className="insights-sub-chip-val">{Math.max(0, avgCommit).toFixed(0)}%</span>
                    </span>
                  </div>
                )
              })() : (
                <div style={{ fontSize: 10, color: 'rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)))', marginTop: 6, fontFamily: 'Outfit,sans-serif' }}>
                  No availability data
                </div>
              )}
            </div>
          )}
          {/* Match Influence Score */}
          <div className="insights-metric">
            <div className="insights-metric-label">
              Match Influence Score
              <InfoTooltip text="(Career wickets + runs in final 25% of overs) ÷ matches played." />
            </div>
            <div className="insights-metric-val green">{matchInfluenceScore ?? '—'}</div>
          </div>
        </div>
      </div>
  )
}
