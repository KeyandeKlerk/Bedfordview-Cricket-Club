'use client'
import Link from 'next/link'

interface Props {
  runs: number
  wickets: number
  oversDisplay: string
  runRate: string
  chase: string | null
  backHref: string
  onScorecard: () => void
  onOptions: () => void
  optionsDisabled?: boolean
  /** Shown as "Inn N" when given. */
  inningsNumber?: number
  isDls?: boolean
  lastOver?: boolean
}

const ghostBtn = {
  minHeight: 44, minWidth: 44, borderRadius: 9, padding: '0 12px',
  background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.15)',
  color: 'var(--muted)', fontSize: 13, fontWeight: 600, cursor: 'pointer',
  touchAction: 'manipulation' as const, flexShrink: 0,
}

export default function ScorerTopBar({
  runs, wickets, oversDisplay, runRate, chase, backHref, onScorecard, onOptions,
  optionsDisabled, inningsNumber, isDls, lastOver,
}: Props) {
  return (
    <div data-testid="score-header" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 'var(--sf-row-pad) 16px' }}>
      <Link href={backHref} aria-label="Back to matches" style={{ color: 'var(--muted)', textDecoration: 'none', fontSize: 'var(--sf-stat)', lineHeight: 1, flexShrink: 0, minHeight: 44, minWidth: 44, marginLeft: -10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>←</Link>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--sf-score)', fontWeight: 900, lineHeight: 1, flexShrink: 0 }}>
            <span style={{ color: 'var(--lime)' }}>{runs}</span>
            <span style={{ color: 'var(--muted)', fontSize: 'var(--sf-score-wkt)' }}>/{wickets}</span>
          </span>
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: 'var(--text)', fontSize: 'var(--sf-body)' }}>{oversDisplay} ov</span>
          {runRate && (
            <span style={{ color: 'var(--dim)', fontSize: 'var(--sf-small)' }}>RR <strong style={{ color: 'var(--text)' }}>{runRate}</strong></span>
          )}
          {lastOver && <span style={{ color: 'var(--red)', fontWeight: 600, fontSize: 'var(--sf-small)' }}>Last over</span>}
          {inningsNumber != null && (
            <span style={{ fontSize: 'var(--sf-label)', color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Inn {inningsNumber}</span>
          )}
        </div>
        {chase && (
          <div data-testid="chase-line" style={{ color: 'var(--gold)', fontWeight: 700, fontSize: 'var(--sf-small)', marginTop: 2 }}>
            {isDls && <span title="DLS Standard Edition (approximate)" style={{ color: 'var(--sky)', letterSpacing: '0.12em', marginRight: 6 }}>DLS</span>}
            {chase}
          </div>
        )}
      </div>
      <button type="button" onClick={onScorecard} style={ghostBtn}>Scorecard</button>
      <button type="button" aria-label="Options" onClick={onOptions} disabled={optionsDisabled} style={{ ...ghostBtn, fontSize: 18, opacity: optionsDisabled ? 0.45 : 1 }}>⚙</button>
    </div>
  )
}
