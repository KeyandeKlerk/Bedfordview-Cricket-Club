import { createServerDb } from '@/lib/supabase/server'
import { getSquadPlayer } from '@/lib/db/people'
import { careerBatting, careerBowling, playerInnings, type PlayerBattingInning, type PlayerBowlingInning } from '@/lib/db/stats'
import { fmt, overs } from '@/lib/stats/formatters'
import ModuleGate from '@/components/ModuleGate'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { notFound } from 'next/navigation'
import Link from 'next/link'

type BowlingScorecard = PlayerBowlingInning

/** Compute best figures (most wickets, fewest runs on tie) from bowling rows */
function computeBestFigures(rows: BowlingScorecard[]): string {
  if (!rows.length) return '—'
  let best: BowlingScorecard | null = null
  for (const r of rows) {
    if (!best) { best = r; continue }
    if ((r.wickets ?? 0) > (best.wickets ?? 0)) { best = r; continue }
    if (r.wickets === best.wickets && (r.runs_conceded ?? 0) < (best.runs_conceded ?? 0)) { best = r }
  }
  return best ? `${best.wickets}/${best.runs_conceded}` : '—'
}


// ── Score chip color ───────────────────────────────────────────────────────────

function scoreChipStyle(runs: number | null): { bg: string; color: string } {
  if (runs == null) return { bg: 'rgb(var(--c-blue-mid) / 0.08)', color: 'rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)))' }
  if (runs >= 50) return { bg: 'rgb(var(--c-green) / 0.15)', color: 'rgb(var(--c-green-bright))' }
  if (runs >= 25) return { bg: 'rgb(var(--c-gold) / 0.15)', color: 'rgb(var(--c-amber))' }
  if (runs < 10)  return { bg: 'rgb(var(--c-red) / 0.13)', color: 'rgb(var(--c-red-bright))' }
  return { bg: 'rgb(var(--c-blue-mid) / 0.10)', color: 'rgb(var(--c-ink-soft) / calc(0.75 * var(--ink-k)))' }
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default async function PlayerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id: playerId } = await params
  const enabled = await getEnabledModules()
  if (!moduleOn(enabled, 'matches')) return <ModuleGate module="matches">{null}</ModuleGate>
  const scoringOn = moduleOn(enabled, 'scoring')

  const db = await createServerDb()
  const playerData = await getSquadPlayer(db, playerId).catch(() => null)
  if (!playerData) notFound()

  const [careerBatRows, careerBowlRows, log] = await Promise.all([
    scoringOn ? careerBatting(db, { playerId }).catch(() => []) : [],
    scoringOn ? careerBowling(db, { playerId }).catch(() => []) : [],
    !scoringOn ? { batting: [] as PlayerBattingInning[], bowling: [] as PlayerBowlingInning[] } : playerInnings(db, playerId).catch(() => ({ batting: [] as PlayerBattingInning[], bowling: [] as PlayerBowlingInning[] })),
  ])

  // Career rows are per team category; fold them for the profile headline.
  const sum = (rows: Record<string, unknown>[], k: string) => rows.reduce((t, r) => t + Number(r[k] ?? 0), 0)
  const bat = careerBatRows.length ? (() => {
    const dismissals = sum(careerBatRows, 'dismissals')
    const runs = sum(careerBatRows, 'total_runs')
    const balls = sum(careerBatRows, 'balls_faced')
    return {
      innings: sum(careerBatRows, 'innings'),
      total_runs: runs,
      highest_score: Math.max(...careerBatRows.map(r => Number(r.highest_score ?? 0))),
      fifties: sum(careerBatRows, 'fifties'),
      hundreds: sum(careerBatRows, 'hundreds'),
      average: dismissals > 0 ? runs / dismissals : null,
      strike_rate: balls > 0 ? (runs / balls) * 100 : null,
    }
  })() : null
  const bowl = careerBowlRows.length ? (() => {
    const balls = sum(careerBowlRows, 'legal_balls')
    const runs = sum(careerBowlRows, 'runs_conceded')
    return {
      wickets: sum(careerBowlRows, 'wickets'),
      runs_conceded: runs,
      economy: balls > 0 ? runs / (balls / 6) : null,
    }
  })() : null
  const batLog = log.batting
  const bowlLog = log.bowling
  const player = {
    id: playerData.id as string,
    display_name: playerData.display_name ?? 'Player',
    nickname: batLog.find(r => r.nickname)?.nickname ?? null,
    batting_style: playerData.batting_style,
    bowling_style: playerData.bowling_style,
    is_active: playerData.is_active ?? false,
    jersey_number: playerData.jersey_number,
  }

  const hasBatting = bat && (bat.innings ?? 0) > 0
  const hasBowling = bowl && (bowl.wickets ?? 0) > 0

  const recentBat = batLog.slice(0, 5)
  const recentBowlWithWickets = bowlLog.filter(r => (r.wickets ?? 0) > 0).slice(0, 5)

  const initials = player.display_name.split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase()

  return (
    <>
      <style>{`
        .pp-page {
          padding-top: var(--nav-h);
          min-height: 100vh;
          padding-bottom: 80px;
        }

        /* ── Hero ── */
        .pp-hero {
          padding: 56px 0 48px;
          border-bottom: 1px solid var(--border);
        }
        .pp-hero-inner {
          display: flex;
          flex-direction: column;
          gap: 28px;
        }
        @media (min-width: 640px) {
          .pp-hero-inner {
            flex-direction: row;
            align-items: flex-start;
            gap: 36px;
          }
        }
        .pp-avatar {
          flex-shrink: 0;
          width: 100px;
          height: 100px;
          border-radius: 50%;
          background: linear-gradient(135deg, #1d4ed8 0%, #0ea5e9 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: var(--font-display);
          font-size: 36px;
          font-weight: 800;
          color: #fff;
          letter-spacing: -0.02em;
          box-shadow: 0 0 0 3px rgba(37,99,235,0.25), 0 8px 32px rgba(37,99,235,0.3);
        }
        @media (min-width: 640px) {
          .pp-avatar {
            width: 120px;
            height: 120px;
            font-size: 44px;
          }
        }
        .pp-hero-info { flex: 1; min-width: 0; }
        .pp-nav-links {
          display: flex;
          align-items: center;
          gap: 16px;
          margin-bottom: 16px;
          font-size: 13px;
        }
        .pp-nav-back {
          color: var(--muted);
          display: inline-flex;
          align-items: center;
          gap: 5px;
          transition: color 0.15s;
        }
        .pp-nav-back:hover { color: var(--text); }
        .pp-nav-sep { color: var(--border-bright); font-size: 11px; }
        .pp-name {
          font-family: var(--font-display);
          font-size: clamp(28px, 5vw, 52px);
          font-weight: 800;
          line-height: 1.0;
          letter-spacing: -0.02em;
          color: var(--text);
          margin-bottom: 6px;
        }
        .pp-nickname {
          font-family: var(--font-body);
          font-size: 15px;
          color: var(--muted);
          margin-bottom: 14px;
          font-style: italic;
        }
        .pp-meta {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
          margin-bottom: 20px;
        }
        .pp-jersey {
          font-family: var(--font-display);
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: var(--sky);
          padding: 3px 10px;
          border-radius: 5px;
          background: rgb(var(--c-sky) / 0.10);
          border: 1px solid rgb(var(--c-sky) / 0.25);
        }
        .pp-stats-link {
          font-family: var(--font-display);
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.04em;
          color: rgb(var(--c-blue-bright));
          display: inline-flex;
          align-items: center;
          gap: 4px;
          transition: color 0.15s;
          padding: 6px 14px;
          border-radius: 6px;
          border: 1px solid rgb(var(--c-blue-bright) / 0.25);
          background: rgba(37,99,235,0.06);
          margin-top: 4px;
        }
        .pp-stats-link:hover {
          color: var(--sky);
          border-color: rgb(var(--c-sky) / 0.4);
          background: rgba(37,99,235,0.12);
        }

        /* ── Highlights grid ── */
        .pp-highlights {
          padding: 48px 0 0;
        }
        .pp-section-label {
          font-family: var(--font-display);
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.25em;
          text-transform: uppercase;
          color: var(--sky);
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 20px;
        }
        .pp-section-label::before {
          content: '';
          display: inline-block;
          width: 20px;
          height: 1px;
          background: var(--sky);
        }
        .pp-cards-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 16px;
        }
        @media (min-width: 640px) {
          .pp-cards-grid {
            grid-template-columns: 1fr 1fr;
          }
        }
        .pp-stat-card {
          background: var(--panel);
          border: 1px solid var(--border);
          border-radius: 14px;
          padding: 28px 24px;
          position: relative;
          overflow: hidden;
        }
        .pp-stat-card::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 2px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.5), transparent);
        }
        .pp-card-label {
          font-family: var(--font-display);
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.2em;
          text-transform: uppercase;
          color: var(--muted);
          margin-bottom: 14px;
        }
        .pp-big-stat {
          font-family: var(--font-display);
          font-size: clamp(44px, 7vw, 64px);
          font-weight: 800;
          line-height: 1;
          letter-spacing: -0.03em;
          color: var(--text);
          margin-bottom: 4px;
        }
        .pp-big-label {
          font-size: 11px;
          color: var(--muted);
          margin-bottom: 20px;
          font-family: var(--font-display);
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .pp-sub-stats {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
          border-top: 1px solid var(--border);
          padding-top: 16px;
          margin-bottom: 12px;
        }
        .pp-sub-stat { text-align: center; }
        .pp-sub-val {
          font-family: var(--font-display);
          font-size: 18px;
          font-weight: 700;
          color: var(--text);
          line-height: 1.1;
        }
        .pp-sub-key {
          font-size: 10px;
          font-family: var(--font-display);
          font-weight: 700;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: var(--muted);
          margin-top: 2px;
        }
        .pp-milestones {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          margin-top: 14px;
        }

        /* ── Recent form ── */
        .pp-form {
          padding-top: 40px;
        }
        .pp-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 4px;
        }
        .pp-chip {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 44px;
          height: 36px;
          border-radius: 8px;
          font-family: var(--font-display);
          font-size: 14px;
          font-weight: 700;
          padding: 0 12px;
          letter-spacing: 0.01em;
        }
        .pp-chip-bowling {
          min-width: 52px;
          background: rgb(var(--c-sky) / 0.10);
          color: var(--sky);
          border: 1px solid rgb(var(--c-sky) / 0.22);
        }

        /* ── No data ── */
        .pp-empty {
          padding: 56px 0;
          text-align: center;
        }
        .pp-empty-icon {
          font-size: 40px;
          margin-bottom: 16px;
          opacity: 0.3;
        }
        .pp-empty-text {
          font-family: var(--font-display);
          font-size: 15px;
          color: var(--muted);
        }
      `}</style>

      <div className="pp-page">
        <div className="container">

          {/* ── Hero ── */}
          <div className="pp-hero">
            <div className="pp-hero-inner">

              {/* Avatar */}
              <div className="pp-avatar">{initials}</div>

              {/* Info */}
              <div className="pp-hero-info">
                <div className="pp-nav-links">
                  <Link href="/squad" className="pp-nav-back">
                    ← Squad
                  </Link>
                </div>

                <h1 className="pp-name">
                  {player.display_name}
                </h1>

                {player.nickname && (
                  <div className="pp-nickname">&ldquo;{player.nickname}&rdquo;</div>
                )}

                <div className="pp-meta">
                  {player.jersey_number != null && (
                    <span className="pp-jersey">#{player.jersey_number}</span>
                  )}
                  {player.batting_style && (
                    <span className="badge badge-blue">{player.batting_style}</span>
                  )}
                  {player.bowling_style && (
                    <span className="badge badge-sky">{player.bowling_style}</span>
                  )}
                  {!player.is_active && (
                    <span className="badge badge-muted">Inactive</span>
                  )}
                </div>

                {scoringOn && <Link href={`/stats/${player.id}`} className="pp-stats-link">
                  View Full Stats →
                </Link>}
              </div>
            </div>
          </div>

          {/* ── Career Highlights ── */}
          {(hasBatting || hasBowling) ? (
            <div className="pp-highlights">
              <div className="pp-section-label">Career Highlights</div>

              <div className="pp-cards-grid">

                {/* Batting card */}
                {hasBatting && bat && (
                  <div className="pp-stat-card">
                    <div className="pp-card-label">Batting</div>
                    <div className="pp-big-stat">{bat.total_runs ?? 0}</div>
                    <div className="pp-big-label">Runs</div>

                    <div className="pp-sub-stats">
                      <div className="pp-sub-stat">
                        <div className="pp-sub-val">{fmt(bat.average, 1)}</div>
                        <div className="pp-sub-key">Average</div>
                      </div>
                      <div className="pp-sub-stat">
                        <div className="pp-sub-val">{fmt(bat.strike_rate, 1)}</div>
                        <div className="pp-sub-key">S/R</div>
                      </div>
                      <div className="pp-sub-stat">
                        <div className="pp-sub-val">
                          {bat.highest_score != null ? bat.highest_score : '—'}
                        </div>
                        <div className="pp-sub-key">Best</div>
                      </div>
                    </div>

                    {((bat.fifties ?? 0) > 0 || (bat.hundreds ?? 0) > 0) && (
                      <div className="pp-milestones">
                        {(bat.fifties ?? 0) > 0 && (
                          <span className="badge badge-gold">{bat.fifties} × 50+</span>
                        )}
                        {(bat.hundreds ?? 0) > 0 && (
                          <span className="badge badge-gold">{bat.hundreds} × 100</span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Bowling card */}
                {hasBowling && bowl && (
                  <div className="pp-stat-card">
                    <div className="pp-card-label">Bowling</div>
                    <div className="pp-big-stat">{bowl.wickets ?? 0}</div>
                    <div className="pp-big-label">Wickets</div>

                    <div className="pp-sub-stats">
                      <div className="pp-sub-stat">
                        <div className="pp-sub-val">
                          {bowl.wickets && bowl.runs_conceded
                            ? (bowl.runs_conceded / bowl.wickets).toFixed(1)
                            : '—'}
                        </div>
                        <div className="pp-sub-key">Average</div>
                      </div>
                      <div className="pp-sub-stat">
                        <div className="pp-sub-val">{fmt(bowl.economy, 1)}</div>
                        <div className="pp-sub-key">Economy</div>
                      </div>
                      <div className="pp-sub-stat">
                        <div className="pp-sub-val">{computeBestFigures(bowlLog)}</div>
                        <div className="pp-sub-key">Best</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : scoringOn && (
            <div className="pp-empty">
              <div className="pp-empty-icon">🏏</div>
              <div className="pp-empty-text">No match data recorded yet</div>
            </div>
          )}

          {/* ── Recent Batting Form ── */}
          {recentBat.length > 0 && (
            <div className="pp-form">
              <div className="pp-section-label">Recent Batting</div>
              <div className="pp-chips">
                {recentBat.map((inning, i) => {
                  const runs = inning.runs
                  const style = scoreChipStyle(runs)
                  return (
                    <span
                      key={inning.innings_id ?? i}
                      className="pp-chip"
                      style={{ background: style.bg, color: style.color, border: `1px solid color-mix(in srgb, ${style.color} 20%, transparent)` }}
                      title={inning.dismissal_type ?? 'not out'}
                    >
                      {runs == null ? '—' : runs}
                    </span>
                  )
                })}
              </div>
            </div>
          )}

          {/* ── Recent Bowling Form ── */}
          {recentBowlWithWickets.length > 0 && (
            <div className="pp-form">
              <div className="pp-section-label">Recent Wicket Hauls</div>
              <div className="pp-chips">
                {recentBowlWithWickets.map((inning, i) => (
                  <span
                    key={inning.innings_id ?? i}
                    className="pp-chip pp-chip-bowling"
                    title={`${overs(inning.legal_balls)} overs`}
                  >
                    {inning.wickets}/{inning.runs_conceded}
                  </span>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>
    </>
  )
}
