import { InfoTooltip } from '@/components/InfoTooltip'
import { fmt, formatDate, labelDismissal } from '@/lib/stats/formatters'
import CSSBarChart from '@/components/stats/charts/CSSBarChart'
import ColorBarChart from '@/components/stats/charts/ColorBarChart'
import { runsPerSeason } from '../_lib/profileHelpers'
import SVGLineChart from '@/components/stats/charts/SVGLineChart'
import FormGuide from '@/components/stats/charts/FormGuide'
import ScatterPlot from '@/components/stats/charts/ScatterPlot'
import WinLossPanel from '@/components/stats/charts/WinLossPanel'
import RollingFormChart from '@/components/stats/charts/RollingFormChart'
import CollapsiblePanel from '@/components/stats/CollapsiblePanel'
import type { ProfileState } from '../_lib/usePlayerProfile'

export function BattingTab({ p }: { p: ProfileState }) {
  const { categoryFilter, showAllBat, setShowAllBat, hasMultipleCategories, careerBat, filteredSeasonBat, filteredBattingLog, dismissalCounts, positionData, visibleBatLog, boundaryRate, consistencyScore, conversionRate, batDotPct, battingPhase, scoringBreakdown, oppPerformance, batWinLoss, strikeRotationRate, scoringFrequency, clutchScoringIndex } = p
  const seasonRuns = runsPerSeason(filteredSeasonBat)
  return (
      <>
        {!careerBat ? (
          <div className="empty-profile">No batting data recorded yet.</div>
        ) : (
          <>
            {/* Primary career cards */}
            <div className="career-cards">
              <div className="career-card highlight-card">
                <div className="career-card-val sky">{fmt(careerBat.total_runs, 0)}</div>
                <div className="career-card-lbl">Career Runs<InfoTooltip text="Total runs scored across all innings." /></div>
              </div>
              <div className="career-card">
                <div className="career-card-val">{fmt(careerBat.average)}</div>
                <div className="career-card-lbl">Average<InfoTooltip text="Runs per dismissal. Not Out innings are excluded from the denominator." /></div>
              </div>
              <div className="career-card">
                <div className="career-card-val">{fmt(careerBat.strike_rate)}</div>
                <div className="career-card-lbl">Strike Rate<InfoTooltip text="Runs scored per 100 balls faced." /></div>
              </div>
              <div className="career-card">
                <div className="career-card-val">{fmt(careerBat.highest_score, 0)}</div>
                <div className="career-card-lbl">High Score</div>
              </div>
            </div>

            {/* Secondary career cards */}
            <div className="career-cards-secondary">
              <div className="career-card">
                <div className="career-card-val sm">{fmt(careerBat.fifties, 0)}</div>
                <div className="career-card-lbl">Half Centuries</div>
              </div>
              <div className="career-card">
                <div className="career-card-val sm">{fmt(careerBat.hundreds, 0)}</div>
                <div className="career-card-lbl">Centuries</div>
              </div>
              <div className="career-card">
                <div className="career-card-val sm">{fmt(careerBat.ducks, 0)}</div>
                <div className="career-card-lbl">Ducks</div>
              </div>
              <div className="career-card">
                <div className="career-card-val sm">{fmt(careerBat.balls_faced, 0)}</div>
                <div className="career-card-lbl">Balls Faced</div>
              </div>
            </div>

            {/* Batting Metrics chips */}
            <CollapsiblePanel title="Batting Metrics">
              <div className="stat-chips">
                {boundaryRate != null && (
                  <div className="stat-chip">
                    <div className="stat-chip-val sky">{boundaryRate}%</div>
                    <div className="stat-chip-lbl">Boundary Rate<InfoTooltip text="Percentage of total runs scored from fours and sixes." /></div>
                  </div>
                )}
                {careerBat && (() => {
                  const bdries = (Number(careerBat.fours) || 0) + (Number(careerBat.sixes) || 0)
                  const bpb = bdries > 0 && careerBat.balls_faced > 0
                    ? (careerBat.balls_faced / bdries).toFixed(1)
                    : null
                  return bpb ? (
                    <div className="stat-chip">
                      <div className="stat-chip-val">{bpb}</div>
                      <div className="stat-chip-lbl">Balls / Bdry<InfoTooltip text="Balls faced per boundary hit. Lower = more attacking." /></div>
                    </div>
                  ) : null
                })()}
                {consistencyScore != null && (
                  <div className="stat-chip">
                    <div className="stat-chip-val green">{consistencyScore}%</div>
                    <div className="stat-chip-lbl">Consistency<InfoTooltip text="Percentage of innings where runs scored ≥ your career average." /></div>
                  </div>
                )}
                {conversionRate != null && (
                  <div className="stat-chip">
                    <div className="stat-chip-val amber">{conversionRate}%</div>
                    <div className="stat-chip-lbl">50→100 Conv.<InfoTooltip text="Percentage of half-centuries converted into centuries." /></div>
                  </div>
                )}
                {batDotPct != null && (
                  <div className="stat-chip">
                    <div className={`stat-chip-val${batDotPct > 50 ? ' red' : ''}`}>{batDotPct}%</div>
                    <div className="stat-chip-lbl">Dot Ball %<InfoTooltip text="Percentage of legal balls faced where no runs were scored." /></div>
                  </div>
                )}
                {strikeRotationRate != null && (
                  <div className="stat-chip">
                    <div className="stat-chip-val">{strikeRotationRate}%</div>
                    <div className="stat-chip-lbl">Strike Rotation<InfoTooltip text="Percentage of balls where 1 or 2 runs were scored — measures intent to rotate strike." /></div>
                  </div>
                )}
                {scoringFrequency != null && (
                  <div className="stat-chip">
                    <div className="stat-chip-val sky">{scoringFrequency}%</div>
                    <div className="stat-chip-lbl">Scoring Freq<InfoTooltip text="Percentage of legal balls where at least 1 run was scored off the bat." /></div>
                  </div>
                )}
                {clutchScoringIndex != null && (
                  <div className="stat-chip">
                    <div className="stat-chip-val amber">{clutchScoringIndex}</div>
                    <div className="stat-chip-lbl">Clutch SR<InfoTooltip text="Strike rate in the final 25% of each innings — measures impact at the death." /></div>
                  </div>
                )}
              </div>
            </CollapsiblePanel>

            {/* Recent Form */}
            {filteredBattingLog.length > 0 && (
              <CollapsiblePanel title="Recent Form" defaultOpen>
                <FormGuide innings={filteredBattingLog} average={careerBat?.average ?? null} />
              </CollapsiblePanel>
            )}

            {/* Rolling Form (8-innings moving average) */}
            {filteredBattingLog.length >= 8 && (
              <CollapsiblePanel title="Rolling Form">
                <RollingFormChart innings={filteredBattingLog} />
              </CollapsiblePanel>
            )}

            {/* Season-by-season table */}
            {filteredSeasonBat.length > 0 && (
              <CollapsiblePanel title="Season by Season" defaultOpen>
                <div className="table-scroll">
                  <table className="season-table">
                    <thead>
                      <tr>
                        <th>Season</th>
                        {hasMultipleCategories && categoryFilter === 'all' && <th>Cat</th>}
                        <th>M</th><th>Inn</th><th>NO</th>
                        <th>Runs</th><th>HS</th><th>Avg</th><th>SR</th>
                        <th>50s</th><th>100s</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSeasonBat.map(s => (
                        <tr key={`${s.season_id}_${(s as any).team_category}`}>
                          <td>{s.seasons?.name ?? s.season_id}</td>
                          {hasMultipleCategories && categoryFilter === 'all' && (
                            <td style={{ textTransform: 'capitalize', fontSize: 11, color: 'rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)))' }}>
                              {(s as any).team_category?.slice(0, 3) ?? '—'}
                            </td>
                          )}
                          <td>{fmt(s.matches, 0)}</td>
                          <td>{fmt(s.innings, 0)}</td>
                          <td>{fmt(s.not_outs, 0)}</td>
                          <td><span className="key-val">{fmt(s.total_runs, 0)}</span></td>
                          <td>{fmt(s.highest_score, 0)}</td>
                          <td>{fmt(s.average)}</td>
                          <td>{fmt(s.strike_rate)}</td>
                          <td>{fmt(s.fifties, 0)}</td>
                          <td>{fmt(s.hundreds, 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CollapsiblePanel>
            )}

            {/* Runs progression chart */}
            {seasonRuns.length >= 2 && (
              <CollapsiblePanel title="Runs Progression">
                <SVGLineChart data={seasonRuns} label="Runs per season" />
              </CollapsiblePanel>
            )}

            {/* Phase analysis */}
            {battingPhase.length > 0 && (
              <CollapsiblePanel title="Batting by Phase">
                <div className="phase-wrap table-scroll">
                  <table className="phase-table">
                    <thead><tr><th>Phase</th><th>Balls</th><th>Runs</th><th>Wkts Lost</th><th>SR</th></tr></thead>
                    <tbody>
                      {battingPhase.map(ph => (
                        <tr key={ph.label}>
                          <td>{ph.label}</td><td>{ph.balls}</td>
                          <td><span className="key-val">{ph.runs}</span></td>
                          <td>{ph.wickets}</td><td>{ph.sr}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CollapsiblePanel>
            )}

            {/* Scoring profile */}
            {scoringBreakdown.length > 0 && (
              <CollapsiblePanel title="Scoring Profile">
                <ColorBarChart
                  items={scoringBreakdown.map(x => ({ label: `${x.label} (${x.pct}%)`, value: x.count, color: x.color }))}
                  maxVal={Math.max(...scoringBreakdown.map(x => x.count), 1)}
                />
              </CollapsiblePanel>
            )}

            {/* Batting position chart */}
            {positionData.length > 0 && (
              <CollapsiblePanel title="Average Runs by Batting Position">
                <CSSBarChart
                  items={positionData.map(p => ({
                    label: `No. ${p.position}`,
                    value: Number(p.avg.toFixed(1)),
                    sublabel: `(${p.innings} inn)`,
                  }))}
                  maxVal={Math.max(...positionData.map(p => p.avg), 1)}
                />
              </CollapsiblePanel>
            )}

            {/* Dismissal breakdown */}
            {dismissalCounts.length > 0 && (
              <CollapsiblePanel title="How Dismissed">
                <CSSBarChart
                  items={dismissalCounts.map(d => ({ label: d.label, value: d.count }))}
                  maxVal={Math.max(...dismissalCounts.map(d => d.count), 1)}
                />
              </CollapsiblePanel>
            )}

            {/* Innings profile scatter */}
            {filteredBattingLog.length >= 3 && (
              <CollapsiblePanel title="Innings Profile">
                <div className="chart-wrap">
                  <ScatterPlot innings={filteredBattingLog} />
                </div>
              </CollapsiblePanel>
            )}

            {/* vs Each Opponent */}
            {oppPerformance.length > 0 && (
              <CollapsiblePanel title="vs Each Opponent">
                <div className="opp-scroll table-scroll">
                  <table className="season-table innings-table">
                    <thead><tr><th style={{ textAlign: 'left' }}>Opponent</th><th>Inn</th><th>Runs</th><th>Avg</th></tr></thead>
                    <tbody>
                      {oppPerformance.map(o => (
                        <tr key={o.opponent}>
                          <td style={{ textAlign: 'left' }}>{o.opponent}</td>
                          <td>{o.innings}</td>
                          <td><span className="key-val">{o.runs}</span></td>
                          <td>{o.avg}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CollapsiblePanel>
            )}

            {/* Batting by Result */}
            <CollapsiblePanel title="Batting by Result">
              <WinLossPanel rows={batWinLoss} statCols={[{ key: 'avg', label: 'Avg' }, { key: 'sr', label: 'SR' }]} />
            </CollapsiblePanel>

            {/* Innings log */}
            {filteredBattingLog.length > 0 && (
              <CollapsiblePanel title="Innings Log">
                <div className="table-scroll">
                  <table className="season-table innings-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left' }}>Date</th>
                        <th style={{ textAlign: 'left' }}>vs</th>
                        <th>Pos</th>
                        <th>Runs</th>
                        <th>Balls</th>
                        <th>SR</th>
                        <th>4s</th>
                        <th>6s</th>
                        <th>How Out</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleBatLog.map((inn, i) => (
                        <tr key={i}>
                          <td style={{ textAlign: 'left' }}>{formatDate(inn.match_date)}</td>
                          <td style={{ textAlign: 'left', color: 'rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)))' }}>
                            {inn.opposition_name ?? '—'}
                          </td>
                          <td>{inn.actual_batting_position ?? '—'}</td>
                          <td><span className="key-val">{fmt(inn.runs, 0)}</span></td>
                          <td>{fmt(inn.balls_faced, 0)}</td>
                          <td>{fmt(inn.strike_rate)}</td>
                          <td>{fmt(inn.fours, 0)}</td>
                          <td>{fmt(inn.sixes, 0)}</td>
                          <td>
                            <span className={`dismissal-chip${!inn.dismissal_type ? ' not-out' : ''}`}>
                              {labelDismissal(inn.dismissal_type)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {filteredBattingLog.length > 30 && (
                  <button className="show-all-btn" onClick={() => setShowAllBat(v => !v)}>
                    {showAllBat
                      ? `Show less`
                      : `Show all ${filteredBattingLog.length} innings`}
                  </button>
                )}
              </CollapsiblePanel>
            )}
          </>
        )}
      </>
  )
}
