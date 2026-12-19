import { InfoTooltip } from '@/components/InfoTooltip'
import { fmt } from '@/lib/stats/formatters'
import CollapsiblePanel from '@/components/stats/CollapsiblePanel'
import type { ProfileState } from '../_lib/usePlayerProfile'

export function FieldingTab({ p }: { p: ProfileState }) {
  const { categoryFilter, hasMultipleCategories, careerField, filteredSeasonField, matchImpactFrequency, fieldingPerMatch } = p
  return (
      <>
        {!careerField ? (
          <div className="empty-profile">No fielding data recorded yet.</div>
        ) : (
          <>
            {/* Career cards */}
            <div className="career-cards">
              <div className="career-card highlight-card">
                <div className="career-card-val sky">{fmt(careerField.total_dismissals, 0)}</div>
                <div className="career-card-lbl">Total Dismissals</div>
              </div>
              <div className="career-card">
                <div className="career-card-val">
                  {fmt((careerField.catches ?? 0) + (careerField.caught_bowled ?? 0), 0)}
                </div>
                <div className="career-card-lbl">Catches</div>
              </div>
              <div className="career-card">
                <div className="career-card-val">{fmt(careerField.stumpings, 0)}</div>
                <div className="career-card-lbl">Stumpings</div>
              </div>
              <div className="career-card">
                <div className="career-card-val">{fmt(careerField.run_outs, 0)}</div>
                <div className="career-card-lbl">Run Outs</div>
              </div>
            </div>

            {/* Fielding Metrics */}
            {(fieldingPerMatch != null || matchImpactFrequency != null) && (
              <CollapsiblePanel title="Fielding Metrics">
                <div className="stat-chips">
                  {fieldingPerMatch != null && (
                    <div className="stat-chip">
                      <div className="stat-chip-val sky">{fieldingPerMatch}</div>
                      <div className="stat-chip-lbl">Fielding / Match<InfoTooltip text="Average fielding dismissals per match played." /></div>
                    </div>
                  )}
                  {matchImpactFrequency != null && (
                    <div className="stat-chip">
                      <div className={`stat-chip-val${matchImpactFrequency >= 50 ? ' green' : ''}`}>{matchImpactFrequency}%</div>
                      <div className="stat-chip-lbl">Match Impact %<InfoTooltip text="Percentage of matches with at least one fielding contribution." /></div>
                    </div>
                  )}
                </div>
              </CollapsiblePanel>
            )}

            {/* Season table */}
            {filteredSeasonField.length > 0 && (
              <CollapsiblePanel title="Season by Season" defaultOpen>
                <div className="table-scroll">
                  <table className="season-table">
                    <thead>
                      <tr>
                        <th>Season</th>
                        {hasMultipleCategories && categoryFilter === 'all' && <th>Cat</th>}
                        <th>M</th>
                        <th>Total</th>
                        <th>Ct</th>
                        <th>C&amp;B</th>
                        <th>St</th>
                        <th>RO</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSeasonField.map(s => (
                        <tr key={`${s.season_id}_${(s as any).team_category}`}>
                          <td>{s.seasons?.name ?? s.season_id}</td>
                          {hasMultipleCategories && categoryFilter === 'all' && (
                            <td style={{ textTransform: 'capitalize', fontSize: 11, color: 'rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)))' }}>
                              {(s as any).team_category?.slice(0, 3) ?? '—'}
                            </td>
                          )}
                          <td>{fmt(s.matches, 0)}</td>
                          <td><span className="key-val">{fmt(s.total_dismissals, 0)}</span></td>
                          <td>{fmt(s.catches, 0)}</td>
                          <td>{fmt(s.caught_bowled, 0)}</td>
                          <td>{fmt(s.stumpings, 0)}</td>
                          <td>{fmt(s.run_outs, 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CollapsiblePanel>
            )}
          </>
        )}
      </>
  )
}
