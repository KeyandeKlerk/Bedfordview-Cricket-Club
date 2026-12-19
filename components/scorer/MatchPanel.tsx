'use client'
import type { BallEvent, InningsState, MatchPlayer } from '@/lib/cricket/types'
import OverDots from './OverDots'

interface Props {
  state: InningsState
  playerName: (id: string) => string
  /** Overs before this one, oldest first (index 0 = over 1). The last two show in `full` detail. */
  completedOvers: BallEvent[][]
  onBallTap: (ball: BallEvent) => void
  /**
   * `compact`: batters, the bowler's figures and this over. `full` also renders the partnership, last wicket,
   * previous two overs and bowlers so far; CSS hides those on short or narrow screens, so rotating never re-renders.
   */
  detail: 'compact' | 'full'
  /** Who is on strike / bowling right now (defaults to the engine's view). */
  strikerId?: string | null
  nonStrikerId?: string | null
  bowlerId?: string | null
  /** For the captain (C) and keeper † markers. */
  matchPlayers?: Pick<MatchPlayer, 'id' | 'is_captain' | 'is_keeper'>[]
  /** ⇅ Swap in the batting header: the next ball is recorded with the batters swapped. */
  onSwap?: () => void
  swapDisabled?: boolean
  /** One line above the tables: the last wicket, or a new bowler coming into the attack. */
  event?: string | null
  /** Projected total at the current run rate (first innings only; null hides it). */
  projected?: number | null
}

const label: React.CSSProperties = { fontSize: 'var(--sf-label)', color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.06em' }
const ellipsis: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }

const strikeRate = (runs: number, balls: number) => (balls > 0 ? ((runs / balls) * 100).toFixed(1) : '–')

function figures(b: { overs: string; maidens: number; runs: number; wickets: number }) {
  return `${b.overs}-${b.maidens}-${b.runs}-${b.wickets}`
}

export default function MatchPanel({
  state, playerName, completedOvers, onBallTap, detail,
  strikerId = state.currentStrikerId, nonStrikerId = state.currentNonStrikerId, bowlerId = state.currentBowlerId,
  matchPlayers = [], onSwap, swapDisabled = false, event = null, projected = null,
}: Props) {
  const markers = (id: string) => {
    const mp = matchPlayers.find(p => p.id === id)
    return (
      <>
        {mp?.is_captain && <span style={{ fontSize: 'var(--sf-label)', color: 'var(--warn)', fontWeight: 700, flexShrink: 0 }}>(C)</span>}
        {mp?.is_keeper && <span style={{ fontSize: 'var(--sf-small)', color: 'var(--muted)', flexShrink: 0 }}>†</span>}
      </>
    )
  }
  const batters = Array.from(new Set([strikerId, nonStrikerId].filter((id): id is string => !!id)))
  const bowler = bowlerId ? state.bowlerStats[bowlerId] : undefined
  const lastWicket = state.fallOfWickets.at(-1)
  const full = detail === 'full'
  const previous = completedOvers.map((balls, i) => ({ over: i + 1, balls })).slice(-2).reverse()
  const bowlersSoFar = Object.values(state.bowlerStats)

  return (
    <div data-testid="match-panel" className="match-panel">
      <style>{`
        .match-panel { display: flex; flex-direction: column; min-width: 0; }
        .match-panel .mp-table { width: 100%; table-layout: fixed; border-collapse: collapse; }
        .match-panel .mp-table th, .match-panel .mp-table td { padding: var(--sf-row-pad) 3px; text-align: center; font-weight: 400; }
        .match-panel .mp-table th:first-child, .match-panel .mp-table td:first-child { text-align: left; padding-left: 12px; }
        .match-panel .mp-table th:last-child, .match-panel .mp-table td:last-child { padding-right: 12px; }
        .match-panel .mp-table thead tr { background: rgb(var(--c-veil) / 0.02); }
        .match-panel .mp-table tbody tr { border-top: 1px solid var(--border); }
        .match-panel .mp-num { width: 34px; }
        /* Runs and overs: the bold figure. The body font, because three digits of the display font need twice the width. */
        .match-panel .mp-main { width: 42px; }
        .match-panel td.mp-figure { font-family: var(--font-body); font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .match-panel .mp-rate { width: 46px; }
        .match-panel .mp-table thead th { padding-top: 0; padding-bottom: 0; }
        .match-panel .mp-swap {
          margin-left: 6px; min-height: 44px; min-width: max-content; padding: 0 10px; border-radius: 10px; flex: none;
          background: rgb(var(--c-sky) / 0.08); border: 1px solid rgb(var(--c-sky) / 0.35); color: var(--accent-text);
          font-size: var(--sf-small); font-weight: 700; cursor: pointer; touch-action: manipulation; white-space: nowrap;
        }
        .match-panel .mp-swap:disabled { opacity: 0.4; cursor: not-allowed; }
        .match-panel .mp-section { border-top: 1px solid var(--border); padding: var(--sf-row-pad) 16px; }
        @media (max-width: 400px) {
          .match-panel .mp-num { width: 28px; }
          .match-panel .mp-main { width: 38px; }
          .match-panel .mp-rate { width: 42px; }
        }
        @media (max-height: 760px) {
          .match-panel .mp-table td { padding-top: 2px; padding-bottom: 2px; }
        }
        /* The smallest phones: Econ and the event line make room for the pad. */
        @media (max-width: 359px), (max-height: 600px) {
          .match-panel .mp-econ { display: none; }
          .match-panel .mp-event { display: none !important; }
        }
        /* The partnership / projection line (§6.2) needs a phone with room to spare. */
        @media (max-height: 800px) {
          .match-panel .mp-partner { display: none !important; }
        }
        @media (max-height: 500px), (max-width: 899px) {
          .match-panel .mp-full { display: none !important; }
        }
      `}</style>

      {event && (
        <div data-testid="event-line" className="mp-event" role="status" style={{ padding: 'calc(var(--sf-row-pad) / 2) 12px', fontSize: 'var(--sf-small)', color: 'var(--accent-text)', fontWeight: 600, ...ellipsis }}>
          {event}
        </div>
      )}

      {/* Batting: the two at the crease, striker first and highlighted. */}
      <div style={{ background: 'var(--panel)', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', overflow: 'hidden' }}>
        <table className="mp-table" aria-label="Batting">
          <colgroup>
            <col />
            <col className="mp-main" /><col className="mp-num" /><col className="mp-num" /><col className="mp-num" /><col className="mp-rate" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">
                <span style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
                  <span style={{ ...label, ...ellipsis }}>Batting</span>
                  {onSwap && (
                    <button type="button" className="mp-swap" onClick={onSwap} disabled={swapDisabled} aria-label="⇅ Swap strike">
                      <span aria-hidden>⇅</span> Swap
                    </button>
                  )}
                </span>
              </th>
              {['R', 'B', '4s', '6s', 'SR'].map(h => <th key={h} scope="col" style={label}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {batters.map(id => {
              const b = state.batterStats[id]
              const isStriker = id === strikerId
              return (
                <tr key={id} aria-current={isStriker ? 'true' : undefined} style={{ background: isStriker ? 'rgb(var(--c-blue-mid) / 0.06)' : 'transparent' }}>
                  <td>
                    <span style={{ fontWeight: 700, fontSize: 'var(--sf-body)', color: isStriker ? 'var(--accent)' : 'var(--text)', display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden', minWidth: 0 }}>
                      {isStriker && <span style={{ color: 'var(--accent)', fontFamily: 'var(--font-display)', fontWeight: 900, flexShrink: 0 }}>*</span>}
                      <span data-testid="batter-name" style={ellipsis}>{playerName(id)}</span>
                      {markers(id)}
                    </span>
                  </td>
                  <td className="mp-figure" style={{ fontSize: 'var(--sf-stat)', color: isStriker ? 'var(--accent)' : 'var(--text)' }}>{b?.runs ?? 0}</td>
                  <td style={{ color: 'var(--muted)', fontSize: 'var(--sf-body)' }}>{b?.balls ?? 0}</td>
                  <td style={{ color: 'var(--muted)', fontSize: 'var(--sf-body)' }}>{b?.fours ?? 0}</td>
                  <td style={{ color: 'var(--muted)', fontSize: 'var(--sf-body)' }}>{b?.sixes ?? 0}</td>
                  <td style={{ color: 'var(--muted)', fontSize: 'var(--sf-small)' }}>{strikeRate(b?.runs ?? 0, b?.balls ?? 0)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {(state.currentPartnership || projected != null || (full && lastWicket)) && (
          <div className="mp-partner" data-testid="partnership-line" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: 'var(--sf-row-pad) 12px', borderTop: '1px solid var(--border)', fontSize: 'var(--sf-small)', color: 'var(--muted)' }}>
            <span style={ellipsis}>
              {state.currentPartnership && (
                <>Partnership <strong style={{ color: 'var(--text)' }}>{state.currentPartnership.runs}</strong> ({state.currentPartnership.balls})</>
              )}
              {state.currentPartnership && projected != null && ' · '}
              {projected != null && <>Projected <strong style={{ color: 'var(--text)' }}>{projected}</strong></>}
            </span>
            {full && lastWicket && (
              <span className="mp-full" style={ellipsis}>
                Last wkt: {playerName(lastWicket.matchPlayerId)} {state.batterStats[lastWicket.matchPlayerId]?.runs ?? 0}
                {' '}({state.batterStats[lastWicket.matchPlayerId]?.balls ?? 0})
              </span>
            )}
          </div>
        )}
      </div>

      {/* Bowling: the current bowler. */}
      <table className="mp-table" aria-label="Bowling">
        <colgroup>
          <col />
          <col className="mp-main" /><col className="mp-num" /><col className="mp-num" /><col className="mp-num" /><col className="mp-rate mp-econ" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col"><span style={label}>Bowling</span></th>
            {['O', 'M', 'R', 'W'].map(h => <th key={h} scope="col" style={label}>{h}</th>)}
            <th scope="col" className="mp-econ" style={label}>Econ</th>
          </tr>
        </thead>
        <tbody>
          {bowlerId ? (
            <tr>
              <td>
                <span style={{ fontWeight: 700, fontSize: 'var(--sf-body)', display: 'flex', alignItems: 'center', gap: 4, overflow: 'hidden' }}>
                  <span data-testid="bowler-name" style={ellipsis}>{playerName(bowlerId)}</span>
                  {markers(bowlerId)}
                </span>
              </td>
              <td className="mp-figure" style={{ fontSize: 'var(--sf-body)' }}>{bowler?.overs ?? '0'}</td>
              <td style={{ color: 'var(--muted)', fontSize: 'var(--sf-body)' }}>{bowler?.maidens ?? 0}</td>
              <td style={{ color: 'var(--muted)', fontSize: 'var(--sf-body)' }}>{bowler?.runs ?? 0}</td>
              <td className="mp-figure" style={{ fontSize: 'var(--sf-body)', color: 'var(--text)' }}>{bowler?.wickets ?? 0}</td>
              <td className="mp-econ" style={{ color: 'var(--muted)', fontSize: 'var(--sf-small)' }}>{bowler && Number.isFinite(bowler.economy) ? bowler.economy.toFixed(2) : '–'}</td>
            </tr>
          ) : (
            <tr><td colSpan={6} style={{ color: 'var(--dim)', fontSize: 'var(--sf-small)' }}>Awaiting bowler</td></tr>
          )}
        </tbody>
      </table>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '0 12px var(--sf-row-pad)', minWidth: 0 }}>
        <div style={{ ...label, display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          This over{state.currentOverBalls.length > 0 && <span style={{ color: 'rgb(var(--c-ink-soft) / calc(0.25 * var(--ink-k)))', textTransform: 'none', letterSpacing: 0 }}>·tap</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, minWidth: 0 }}>
          <OverDots balls={state.currentOverBalls} onBallTap={onBallTap} compact overNumber={completedOvers.length + 1} />
        </div>
      </div>

      {full && previous.length > 0 && (
        <div className="mp-full mp-section">
          {previous.map(o => (
            <div key={o.over} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ ...label, width: 58, flexShrink: 0 }}>Over {o.over}</span>
              <OverDots balls={o.balls} onBallTap={onBallTap} compact overNumber={o.over} />
            </div>
          ))}
        </div>
      )}

      {full && bowlersSoFar.length > 0 && (
        <div className="mp-full mp-section" style={{ fontSize: 'var(--sf-small)', color: 'var(--muted)' }}>
          <span style={{ ...label, marginRight: 6 }}>Bowlers</span>
          {bowlersSoFar.map((b, i) => (
            <span key={b.matchPlayerId}>
              {i > 0 && ' · '}
              {playerName(b.matchPlayerId)} <strong style={{ color: 'var(--text)' }}>{figures(b)}</strong>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
