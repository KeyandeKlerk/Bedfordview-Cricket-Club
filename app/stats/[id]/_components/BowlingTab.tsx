import { InfoTooltip } from '@/components/InfoTooltip'
import { overs, fmt, bestFigures, formatDate, bowlingAvgFmt } from '@/lib/stats/formatters'
import CSSBarChart from '@/components/stats/charts/CSSBarChart'
import ColorBarChart from '@/components/stats/charts/ColorBarChart'
import WinLossPanel from '@/components/stats/charts/WinLossPanel'
import CollapsiblePanel from '@/components/stats/CollapsiblePanel'
import type { ProfileState } from '../_lib/usePlayerProfile'

export function BowlingTab({ p }: { p: ProfileState }) {
  const { categoryFilter, showAllBowl, setShowAllBowl, hasMultipleCategories, careerBowl, filteredSeasonBowl, filteredBowlingLog, visibleBowlLog, bowlingPhase, bowlDotPct, wicketTypes, wicketOvers, impactWickets, overConsistencyScore, bowlWinLoss, wicketImpactScore, dotToBoundaryRatio } = p
  return (
      <>
        {!careerBowl ? (
          <div className="empty-profile">No bowling data recorded yet.</div>
        ) : (
          <>
            {/* Primary career cards */}
            <div className="career-cards">
              <div className="career-card highlight-card">
                <div className="career-card-val sky">{fmt(careerBowl.wickets, 0)}</div>
                <div className="career-card-lbl">Career Wickets</div>
              </div>
              <div className="career-card">
                <div className="career-card-val">{fmt(careerBowl.economy)}</div>
                <div className="career-card-lbl">Economy</div>
              </div>
              <div className="career-card">
                <div className="career-card-val">
                  {bestFigures(careerBowl.best_bowling_wickets, careerBowl.best_bowling_runs)}
                </div>
                <div className="career-card-lbl">Best Figures</div>
              </div>
              <div className="career-card">
                <div className="career-card-val">
                  {bowlingAvgFmt(careerBowl.runs_conceded, careerBowl.wickets)}
                </div>
                <div className="career-card-lbl">Average</div>
              </div>
            </div>

            {/* Secondary cards */}
            <div className="career-cards-secondary">
              <div className="career-card">
                <div className="career-card-val sm">{overs(careerBowl.legal_balls)}</div>
                <div className="career-card-lbl">Overs Bowled</div>
              </div>
              <div className="career-card">
                <div className="career-card-val sm">{fmt(careerBowl.maidens, 0)}</div>
                <div className="career-card-lbl">Maidens</div>
              </div>
              <div className="career-card">
                <div className="career-card-val sm">{fmt(careerBowl.wides, 0)}</div>
                <div className="career-card-lbl">Wides</div>
              </div>
              <div className="career-card">
                <div className="career-card-val sm">{fmt(careerBowl.no_balls, 0)}</div>
                <div className="career-card-lbl">No Balls</div>
              </div>
              <div className="career-card">
                <div className="career-card-val sm">{fmt(careerBowl.boundaries, 0)}</div>
                <div className="career-card-lbl">Boundaries</div>
              </div>
            </div>

            {/* Bowling Metrics chips */}
            <CollapsiblePanel title="Bowling Metrics">
              <div className="stat-chips">
                <div className="stat-chip">
                  <div className="stat-chip-val sky">
                    {careerBowl.matches > 0 ? (Number(careerBowl.wickets) / Number(careerBowl.matches)).toFixed(1) : '—'}
                  </div>
                  <div className="stat-chip-lbl">Wkts / Match</div>
                </div>
                <div className="stat-chip">
                  <div className="stat-chip-val">
                    {careerBowl.wickets > 0 ? Math.round(Number(careerBowl.legal_balls) / Number(careerBowl.wickets)) : '—'}
                  </div>
                  <div className="stat-chip-lbl">Strike Rate</div>
                </div>
                {bowlDotPct != null && (
                  <div className="stat-chip">
                    <div className={`stat-chip-val${bowlDotPct >= 40 ? ' green' : ''}`}>{bowlDotPct}%</div>
                    <div className="stat-chip-lbl">Dot Ball %</div>
                  </div>
                )}
                {careerBowl.legal_balls > 0 && (() => {
                  const ovsFloat = Number(careerBowl.legal_balls) / 6
                  return <>
                    <div className="stat-chip">
                      <div className="stat-chip-val">{(Number(careerBowl.wides) / ovsFloat).toFixed(2)}</div>
                      <div className="stat-chip-lbl">Wd / Over</div>
                    </div>
                    <div className="stat-chip">
                      <div className="stat-chip-val">{(Number(careerBowl.no_balls) / ovsFloat).toFixed(2)}</div>
                      <div className="stat-chip-lbl">NB / Over</div>
                    </div>
                    <div className="stat-chip">
                      <div className="stat-chip-val">{(Number(careerBowl.boundaries) / ovsFloat).toFixed(2)}</div>
                      <div className="stat-chip-lbl">Bdry / Over</div>
                    </div>
                  </>
                })()}
                {wicketImpactScore != null && (
                  <div className="stat-chip">
                    <div className="stat-chip-val amber">{wicketImpactScore}</div>
                    <div className="stat-chip-lbl">Wicket Impact<InfoTooltip text="Wickets weighted by phase: Early ×1.0, Middle ×1.2, Death ×1.5." /></div>
                  </div>
                )}
                {overConsistencyScore != null && (
                  <div className="stat-chip">
                    <div className={`stat-chip-val${overConsistencyScore >= 60 ? ' green' : ''}`}>{overConsistencyScore}%</div>
                    <div className="stat-chip-lbl">Over Consistency<InfoTooltip text="1 − (σ/μ) of runs per over, as a percentage. Higher = more consistent economy." /></div>
                  </div>
                )}
                {dotToBoundaryRatio != null && (
                  <div className="stat-chip">
                    <div className="stat-chip-val sky">{dotToBoundaryRatio}</div>
                    <div className="stat-chip-lbl">Dot:Boundary<InfoTooltip text="Ratio of dot balls bowled to boundaries conceded. Higher is better." /></div>
                  </div>
                )}
              </div>
            </CollapsiblePanel>

            {/* Season table */}
            {filteredSeasonBowl.length > 0 && (
              <CollapsiblePanel title="Season by Season" defaultOpen>
                <div className="table-scroll">
                  <table className="season-table">
                    <thead>
                      <tr>
                        <th>Season</th>
                        {hasMultipleCategories && categoryFilter === 'all' && <th>Cat</th>}
                        <th>M</th><th>O</th><th>Mdns</th>
                        <th>Wkts</th><th>Runs</th><th>Best</th>
                        <th>Avg</th><th>Econ</th>
                        <th>Wd</th><th>NB</th><th>Bdry</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSeasonBowl.map(s => (
                        <tr key={`${s.season_id}_${(s as any).team_category}`}>
                          <td>{s.seasons?.name ?? s.season_id}</td>
                          {hasMultipleCategories && categoryFilter === 'all' && (
                            <td style={{ textTransform: 'capitalize', fontSize: 11, color: 'rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)))' }}>
                              {(s as any).team_category?.slice(0, 3) ?? '—'}
                            </td>
                          )}
                          <td>{fmt(s.matches, 0)}</td>
                          <td>{overs(s.legal_balls)}</td>
                          <td>{fmt(s.maidens, 0)}</td>
                          <td><span className="key-val">{fmt(s.wickets, 0)}</span></td>
                          <td>{fmt(s.runs_conceded, 0)}</td>
                          <td>{bestFigures(s.best_bowling_wickets, s.best_bowling_runs)}</td>
                          <td>{bowlingAvgFmt(s.runs_conceded, s.wickets)}</td>
                          <td>{fmt(s.economy)}</td>
                          <td>{fmt(s.wides, 0)}</td>
                          <td>{fmt(s.no_balls, 0)}</td>
                          <td>{fmt((s as any).boundaries, 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CollapsiblePanel>
            )}

            {/* Bowling phase analysis */}
            {bowlingPhase.length > 0 && (
              <CollapsiblePanel title="Bowling by Phase">
                <div className="phase-wrap table-scroll">
                  <table className="phase-table">
                    <thead><tr><th>Phase</th><th>Balls</th><th>Runs</th><th>Wkts</th><th>Econ</th></tr></thead>
                    <tbody>
                      {bowlingPhase.map(ph => (
                        <tr key={ph.label}>
                          <td>{ph.label}</td><td>{ph.legalBalls}</td><td>{ph.runs}</td>
                          <td><span className="key-val">{ph.wickets}</span></td><td>{ph.economy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CollapsiblePanel>
            )}

            {/* Wicket type breakdown */}
            {wicketTypes.length > 0 && (
              <CollapsiblePanel title="Wicket Types">
                <CSSBarChart
                  items={wicketTypes.map(w => ({ label: w.label, value: w.count }))}
                  maxVal={Math.max(...wicketTypes.map(w => w.count), 1)}
                />
              </CollapsiblePanel>
            )}

            {/* When Do You Take Wickets */}
            {wicketOvers.length > 0 && (
              <CollapsiblePanel title="When Do You Take Wickets?">
                <ColorBarChart
                  items={wicketOvers.map(w => ({ label: `Over ${w.over}`, value: w.count }))}
                  maxVal={Math.max(...wicketOvers.map(w => w.count), 1)}
                />
              </CollapsiblePanel>
            )}

            {/* Wicket Quality */}
            {impactWickets.length > 0 && (
              <CollapsiblePanel title="Wicket Quality">
                <ColorBarChart
                  items={impactWickets.map(w => ({ label: w.label, value: w.count, color: w.color }))}
                  maxVal={Math.max(...impactWickets.map(w => w.count), 1)}
                />
              </CollapsiblePanel>
            )}

            {/* Bowling by Result */}
            <CollapsiblePanel title="Bowling by Result">
              <WinLossPanel rows={bowlWinLoss} statCols={[{ key: 'wickets', label: 'Wkts' }, { key: 'economy', label: 'Econ' }]} />
            </CollapsiblePanel>

            {/* Bowling innings log */}
            {filteredBowlingLog.length > 0 && (
              <CollapsiblePanel title="Bowling Log">
                <div className="table-scroll">
                  <table className="season-table innings-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left' }}>Date</th>
                        <th style={{ textAlign: 'left' }}>vs</th>
                        <th>Overs</th>
                        <th>Mdns</th>
                        <th>Wkts</th>
                        <th>Runs</th>
                        <th>Wd</th>
                        <th>NB</th>
                        <th>Econ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleBowlLog.map((inn, i) => (
                        <tr key={i}>
                          <td style={{ textAlign: 'left' }}>{formatDate(inn.match_date)}</td>
                          <td style={{ textAlign: 'left', color: 'rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)))' }}>
                            {inn.opposition_name ?? '—'}
                          </td>
                          <td>{overs(inn.legal_balls)}</td>
                          <td>{fmt(inn.maidens, 0)}</td>
                          <td><span className="key-val">{fmt(inn.wickets, 0)}</span></td>
                          <td>{fmt(inn.runs_conceded, 0)}</td>
                          <td>{fmt(inn.wides, 0)}</td>
                          <td>{fmt(inn.no_balls, 0)}</td>
                          <td>{fmt(inn.economy)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {filteredBowlingLog.length > 30 && (
                  <button className="show-all-btn" onClick={() => setShowAllBowl(v => !v)}>
                    {showAllBowl
                      ? `Show less`
                      : `Show all ${filteredBowlingLog.length} innings`}
                  </button>
                )}
              </CollapsiblePanel>
            )}
          </>
        )}
      </>
  )
}
