'use client'
import Link from 'next/link'

interface Props {
  backHref: string
  /** Online only: "all saved" or "N to sync". Offline the offline banner carries the status and this is null. */
  syncText: string | null
  competition?: string
  /** Overs per innings (after any revision). */
  oversLimit: number
  battingName: string
  bowlingName: string
  runs: number
  wickets: number
  oversDisplay: string
  inningsNumber: number
  /** Innings 2: the runs to win. */
  target: number | null
  /** The chase text (innings 2), shown instead of the run rate. */
  chase: string | null
  runRate: string
  freeHit: boolean
  isDls?: boolean
  lastOver?: boolean
  /** Undo (redesign §6.6): right of the bar; on short screens, where the bar row is hidden, at the end of the score row. */
  undo?: React.ReactNode
}

const ellipsis: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }

/**
 * The status bar (back link, online status) and the match card: both teams with the batting side highlighted, then one
 * line with the chase or run rate, a coming free hit and the last over. On screens under 760px tall the bar row, the competition
 * line and the other team's row drop out (CSS; the back arrow moves into the card), so the card is two lines.
 */
export default function ScorerTopBar({
  backHref, syncText, competition, oversLimit, battingName, bowlingName, runs, wickets, oversDisplay, inningsNumber,
  target, chase, runRate, freeHit, isDls, lastOver, undo,
}: Props) {
  const line: React.ReactNode[] = []
  if (chase) line.push(<span key="chase">{chase}</span>)
  else if (runRate) line.push(<span key="rr" style={{ color: 'var(--muted)', fontWeight: 600 }}>Run rate <strong style={{ color: 'var(--text)' }}>{runRate}</strong></span>)
  if (freeHit) line.push(<span key="fh" style={{ color: 'rgb(var(--c-amber))', fontWeight: 800 }}>Free hit next ball</span>)
  if (lastOver) line.push(<span key="lo" style={{ color: 'var(--red)', fontWeight: 700 }}>Last over</span>)

  return (
    <div className="scorer-topbar" style={{ padding: '0 12px' }}>
      <style>{`
        .scorer-topbar .tb-back-inline, .scorer-topbar .tb-undo-inline { display: none; }
        /* Short screens: no bar row (the back arrow moves into the card) and no competition / other-team rows. */
        @media (max-height: 760px) {
          .scorer-topbar .tb-meta, .scorer-topbar .tb-other, .scorer-topbar .tb-bar { display: none !important; }
          .scorer-topbar .tb-back-inline, .scorer-topbar .tb-undo-inline { display: inline-flex; }
          .scorer-topbar .tb-card { margin-top: 4px; }
        }
      `}</style>
      <div className="tb-bar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 32 }}>
        <Link href={backHref} style={{ color: 'var(--muted)', textDecoration: 'none', fontSize: 'var(--sf-small)', fontWeight: 600, minHeight: 44, display: 'inline-flex', alignItems: 'center', marginLeft: -4, padding: '0 4px' }}>
          ← Matches
        </Link>
        {syncText && (
          <span data-testid="bar-status" style={{ fontSize: 'var(--sf-label)', color: 'var(--muted)', ...ellipsis }}>
            <span style={{ color: 'rgb(var(--c-green))' }}>●</span> Online · {syncText}
          </span>
        )}
        <span style={{ flex: 1 }} />
        {undo}
      </div>
      <div data-testid="score-header" className="tb-card" style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 10, padding: '6px 10px', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div className="tb-meta" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 'var(--sf-label)', color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          <span style={ellipsis}>{competition ? `${competition} · ` : ''}{oversLimit} ov</span>
          <span style={{ color: 'var(--red)', fontWeight: 700, flexShrink: 0 }}>● Live</span>
        </div>
        <div data-testid="batting-row" aria-current="true" style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <Link href={backHref} className="tb-back-inline" aria-label="Back to matches"
            style={{ color: 'var(--muted)', textDecoration: 'none', fontSize: 'var(--sf-stat)', minHeight: 44, minWidth: 44, margin: '-6px 0 -6px -10px', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>←</Link>
          <span style={{ fontWeight: 700, color: 'var(--text)', fontSize: 'var(--sf-body)', flex: 1, ...ellipsis }}>{battingName}</span>
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--sf-score)', fontWeight: 900, lineHeight: 1, flexShrink: 0 }}>
            <span style={{ color: 'var(--accent)' }}>{runs}</span>
            <span style={{ color: 'var(--muted)', fontSize: 'var(--sf-score-wkt)' }}>/{wickets}</span>
          </span>
          <span style={{ color: 'var(--muted)', fontSize: 'var(--sf-small)', flexShrink: 0 }}>({oversDisplay} ov)</span>
        </div>
        <div data-testid="other-row" className="tb-other" style={{ display: 'flex', gap: 8, fontSize: 'var(--sf-small)', color: 'var(--dim)', minWidth: 0 }}>
          <span style={{ flex: 1, ...ellipsis }}>{bowlingName}</span>
          <span style={{ flexShrink: 0 }}>{inningsNumber >= 2 && target != null ? `Target ${target}` : 'Yet to bat'}</span>
        </div>
        {(line.length > 0 || undo) && (
          <div className="tb-line-row" style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {line.length > 0 ? (
            <div data-testid="chase-line" style={{ flex: 1, minWidth: 0, color: 'var(--warn)', fontWeight: 700, fontSize: 'var(--sf-small)', display: 'flex', flexWrap: 'wrap', columnGap: 10 }}>
              {isDls && <span title="DLS Standard Edition (approximate)" style={{ color: 'var(--accent-text)', letterSpacing: '0.12em' }}>DLS</span>}
              {line}
            </div>
          ) : <span style={{ flex: 1 }} />}
            {undo && <span className="tb-undo-inline" style={{ flexShrink: 0, marginLeft: 'auto' }}>{undo}</span>}
          </div>
        )}
      </div>
    </div>
  )
}
