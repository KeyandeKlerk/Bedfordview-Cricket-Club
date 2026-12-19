import { fmt } from '@/lib/stats/formatters'
import type { ProfileState } from '../_lib/usePlayerProfile'

export function MatchupsTab({ p }: { p: ProfileState }) {
  const { matchupBatterRows, matchupBowlerRows, wave4Loaded, phaseBatRows, phaseBowlRows } = p
  return (
      <>
        {!wave4Loaded ? (
          <div className="empty-profile">Loading matchup data…</div>
        ) : (
          <>
            {/* Phase Batting */}
            {phaseBatRows.length > 0 && (
              <div className="profile-panel">
                <div className="panel-header"><div className="panel-title">Phase Batting</div></div>
                <div className="table-scroll">
                  <table className="season-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left' }}>Phase</th>
                        <th>Balls</th>
                        <th>Runs</th>
                        <th>SR</th>
                        <th>Dots</th>
                        <th>Bdry</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(['powerplay', 'middle', 'death'] as const).map(ph => {
                        const r = phaseBatRows.find((x: any) => x.phase === ph)
                        if (!r) return null
                        return (
                          <tr key={ph}>
                            <td style={{ textAlign: 'left', textTransform: 'capitalize' }}>{ph === 'powerplay' ? 'Powerplay' : ph === 'middle' ? 'Middle' : 'Death'}</td>
                            <td>{fmt(r.balls, 0)}</td>
                            <td><span className="key-val">{fmt(r.runs, 0)}</span></td>
                            <td>{fmt(r.strike_rate)}</td>
                            <td>{fmt(r.dot_balls, 0)}</td>
                            <td>{fmt(r.boundaries, 0)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Phase Bowling */}
            {phaseBowlRows.length > 0 && (
              <div className="profile-panel">
                <div className="panel-header"><div className="panel-title">Phase Bowling</div></div>
                <div className="table-scroll">
                  <table className="season-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left' }}>Phase</th>
                        <th>Balls</th>
                        <th>Runs</th>
                        <th>Wkts</th>
                        <th>Econ</th>
                        <th>Dots</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(['powerplay', 'middle', 'death'] as const).map(ph => {
                        const r = phaseBowlRows.find((x: any) => x.phase === ph)
                        if (!r) return null
                        return (
                          <tr key={ph}>
                            <td style={{ textAlign: 'left', textTransform: 'capitalize' }}>{ph === 'powerplay' ? 'Powerplay' : ph === 'middle' ? 'Middle' : 'Death'}</td>
                            <td>{fmt(r.legal_balls, 0)}</td>
                            <td>{fmt(r.runs_conceded, 0)}</td>
                            <td><span className="key-val">{fmt(r.wickets, 0)}</span></td>
                            <td>{fmt(r.economy)}</td>
                            <td>{fmt(r.dot_balls, 0)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Batter vs Bowlers */}
            {matchupBatterRows.length > 0 && (
              <div className="profile-panel">
                <div className="panel-header"><div className="panel-title">As Batter — vs Bowlers</div></div>
                <div className="table-scroll">
                  <table className="season-table innings-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left' }}>Bowler</th>
                        <th>Balls</th>
                        <th>Runs</th>
                        <th>SR</th>
                        <th>Dis</th>
                        <th>Bdry%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matchupBatterRows.map((r: any, i: number) => (
                        <tr key={i}>
                          <td style={{ textAlign: 'left' }}>{r.bowler_name ?? '—'}</td>
                          <td>{fmt(r.balls, 0)}</td>
                          <td><span className="key-val">{fmt(r.runs, 0)}</span></td>
                          <td>{fmt(r.strike_rate)}</td>
                          <td>{fmt(r.dismissals, 0)}</td>
                          <td>{r.boundary_pct != null ? `${Number(r.boundary_pct).toFixed(0)}%` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Bowler vs Batters */}
            {matchupBowlerRows.length > 0 && (
              <div className="profile-panel">
                <div className="panel-header"><div className="panel-title">As Bowler — vs Batters</div></div>
                <div className="table-scroll">
                  <table className="season-table innings-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left' }}>Batter</th>
                        <th>Balls</th>
                        <th>Runs</th>
                        <th>SR</th>
                        <th>Dis</th>
                        <th>Bdry%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matchupBowlerRows.map((r: any, i: number) => (
                        <tr key={i}>
                          <td style={{ textAlign: 'left' }}>{r.batter_name ?? '—'}</td>
                          <td>{fmt(r.balls, 0)}</td>
                          <td><span className="key-val">{fmt(r.runs, 0)}</span></td>
                          <td>{fmt(r.strike_rate)}</td>
                          <td>{fmt(r.dismissals, 0)}</td>
                          <td>{r.boundary_pct != null ? `${Number(r.boundary_pct).toFixed(0)}%` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {matchupBatterRows.length === 0 && matchupBowlerRows.length === 0 && phaseBatRows.length === 0 && phaseBowlRows.length === 0 && (
              <div className="empty-profile">Matchup data isn&apos;t available for this player.</div>
            )}
          </>
        )}
      </>
  )
}
