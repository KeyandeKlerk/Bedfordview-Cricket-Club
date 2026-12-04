'use client'
import type { ReactNode } from 'react'
import type { BallEvent, InningsState, MatchPlayer } from '@/lib/cricket/types'
import OverDots from './OverDots'

interface Props {
  state: InningsState
  playerName: (id: string) => string
  /** Overs before this one, oldest first (index 0 = over 1). The last two show in `full` detail. */
  completedOvers: BallEvent[][]
  onBallTap: (ball: BallEvent) => void
  /** The compact Undo control, shown at the end of the this-over row. */
  undo: ReactNode
  /**
   * `compact`: batters, the bowler's figures, this over and Undo. `full` also renders the partnership, last wicket,
   * previous two overs and bowlers so far; CSS hides those on short or narrow screens, so rotating never re-renders.
   */
  detail: 'compact' | 'full'
  /** Who is on strike / bowling right now (defaults to the engine's view). */
  strikerId?: string | null
  nonStrikerId?: string | null
  bowlerId?: string | null
  /** For the captain (C) and keeper † markers. */
  matchPlayers?: Pick<MatchPlayer, 'id' | 'is_captain' | 'is_keeper'>[]
}

const label: React.CSSProperties = { fontSize: 'var(--sf-label)', color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.06em' }
const ellipsis: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }

function figures(b: { overs: string; maidens: number; runs: number; wickets: number }) {
  return `${b.overs}-${b.maidens}-${b.runs}-${b.wickets}`
}

export default function MatchPanel({
  state, playerName, completedOvers, onBallTap, undo, detail,
  strikerId = state.currentStrikerId, nonStrikerId = state.currentNonStrikerId, bowlerId = state.currentBowlerId,
  matchPlayers = [],
}: Props) {
  const markers = (id: string) => {
    const mp = matchPlayers.find(p => p.id === id)
    return (
      <>
        {mp?.is_captain && <span style={{ fontSize: 'var(--sf-label)', color: 'var(--gold)', fontWeight: 700, flexShrink: 0 }}>(C)</span>}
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
        .match-panel .mp-batter-grid {
          display: grid; grid-template-columns: minmax(0, 1fr) 38px 34px 28px 28px; gap: 0 6px;
          padding: var(--sf-row-pad) 16px; border-bottom: 1px solid var(--border);
        }
        .match-panel .mp-col { text-align: center; align-self: center; }
        .match-panel .mp-section { border-top: 1px solid var(--border); padding: var(--sf-row-pad) 16px; }
        @media (max-width: 400px) {
          .match-panel .mp-batter-grid { grid-template-columns: minmax(0, 1fr) 34px 30px 26px 26px; gap: 0 4px; padding: 5px 10px; }
        }
        @media (max-height: 500px), (max-width: 899px) {
          .match-panel .mp-full { display: none !important; }
        }
      `}</style>

      {/* Batters */}
      <div style={{ background: 'var(--panel)', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', overflow: 'hidden' }}>
        <div className="mp-batter-grid" style={{ background: 'rgba(255,255,255,0.02)' }}>
          {['Batter', 'R', 'B', '4s', '6s'].map((h, i) => (
            <span key={h} style={{ ...label, textAlign: i > 0 ? 'center' : 'left' }}>{h}</span>
          ))}
        </div>
        {batters.map(id => {
          const b = state.batterStats[id]
          const isStriker = id === strikerId
          return (
            <div key={id} className="mp-batter-grid" style={{ background: isStriker ? 'rgba(59,130,246,0.06)' : 'transparent' }}>
              <span style={{ fontWeight: 700, fontSize: 'var(--sf-body)', color: isStriker ? 'var(--lime)' : 'var(--text)', display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden', minWidth: 0 }}>
                {isStriker && <span style={{ color: 'var(--lime)', fontFamily: 'var(--font-display)', fontWeight: 900, flexShrink: 0 }}>*</span>}
                <span data-testid="batter-name" style={ellipsis}>{playerName(id)}</span>
                {markers(id)}
              </span>
              <span className="mp-col" style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 'var(--sf-stat)', color: isStriker ? 'var(--lime)' : 'var(--text)' }}>{b?.runs ?? 0}</span>
              <span className="mp-col" style={{ color: 'var(--muted)', fontSize: 'var(--sf-body)' }}>{b?.balls ?? 0}</span>
              <span className="mp-col" style={{ color: 'var(--lime)', fontSize: 'var(--sf-body)', fontWeight: 700 }}>{b?.fours ?? 0}</span>
              <span className="mp-col" style={{ color: 'var(--gold)', fontSize: 'var(--sf-body)', fontWeight: 700 }}>{b?.sixes ?? 0}</span>
            </div>
          )
        })}
        {full && (state.currentPartnership || lastWicket) && (
          <div className="mp-full" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: 'var(--sf-row-pad) 16px', fontSize: 'var(--sf-small)', color: 'var(--muted)' }}>
            {state.currentPartnership && (
              <span>Partnership <strong style={{ color: 'var(--text)' }}>{state.currentPartnership.runs}</strong> ({state.currentPartnership.balls})</span>
            )}
            {lastWicket && (
              <span style={ellipsis}>
                Last wkt: {playerName(lastWicket.matchPlayerId)} {state.batterStats[lastWicket.matchPlayerId]?.runs ?? 0}
                {' '}({state.batterStats[lastWicket.matchPlayerId]?.balls ?? 0})
              </span>
            )}
          </div>
        )}
      </div>

      {/* Bowler + this over */}
      <div style={{ padding: 'var(--sf-row-pad) 16px calc(var(--sf-row-pad) / 2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        {bowlerId ? (
          <>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ ...label, marginBottom: 1 }}>Bowling</div>
              <div style={{ fontWeight: 700, fontSize: 'var(--sf-body)', display: 'flex', alignItems: 'center', gap: 4, overflow: 'hidden' }}>
                <span data-testid="bowler-name" style={ellipsis}>{playerName(bowlerId)}</span>
                {markers(bowlerId)}
              </div>
            </div>
            {bowler && (
              <div data-testid="bowler-figures" style={{ textAlign: 'right', flexShrink: 0, fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--sf-body)', color: 'var(--text)' }}>
                {figures(bowler)}
              </div>
            )}
          </>
        ) : (
          <div style={{ color: 'var(--dim)', fontSize: 'var(--sf-small)' }}>Awaiting bowler</div>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '0 12px var(--sf-row-pad)', minWidth: 0 }}>
        <div style={{ ...label, display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          This over{state.currentOverBalls.length > 0 && <span style={{ color: 'rgba(147,197,253,0.25)', textTransform: 'none', letterSpacing: 0 }}>·tap</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, minWidth: 0 }}>
          <OverDots balls={state.currentOverBalls} onBallTap={onBallTap} compact overNumber={completedOvers.length + 1} />
          {undo}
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
