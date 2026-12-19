'use client'
import { useEffect, useRef, useState } from 'react'
import DialogFrame from '@/components/ui/DialogFrame'
import { createBrowserDb } from '@/lib/supabase/browser'
import { getAllMatchBalls, getScorecard } from '@/lib/db/cricket'
import { computeInningsState } from '@/lib/cricket/engine'
import { dismissalShortText, localScorecard, type LocalInningsCard } from '@/lib/cricket/localScorecard'
import type { BallEvent, TeamSide } from '@/lib/cricket/types'

interface Props {
  matchId: string
  /** The innings being scored, kept out of the server read (it comes from `current`). */
  currentInningsId?: string | null
  /** The innings being scored, from the scorer's state: up to date ball by ball, offline too. */
  current: LocalInningsCard
  currentLabel: string
  online: boolean
  variant: 'dialog' | 'tab'
  onClose?: () => void
  /** Team name for an earlier innings' heading ("Innings 1 · Opposition"). */
  sideName?: (side: TeamSide) => string
}

/** A downward drag on the dialog's header of at least this many pixels closes it. */
export const SWIPE_CLOSE_PX = 80

type EarlierInnings = { id: string; number: number; side: TeamSide; card: LocalInningsCard }

/**
 * Earlier innings read this session, per match and current innings (a finished innings does not change, and a new
 * current innings reads again). Kept outside the component so closing and reopening the dialog does not re-read.
 */
const earlierCache = new Map<string, EarlierInnings[]>()

/** Earlier innings from the server: the scorecard views (names, how out) and their ball logs (FoW, partnerships). */
async function loadEarlier(matchId: string, currentInningsId: string | null | undefined): Promise<EarlierInnings[]> {
  const db = createBrowserDb()
  const card = await getScorecard(db, matchId)
  const names = new Map(card.players.map(p => [p.id as string, (p.display_name ?? 'Unknown') as string]))
  const name = (id: string) => names.get(id) ?? '?'
  const earlier = card.innings.filter(i => i.id !== currentInningsId && i.status !== 'pending')
  const out: EarlierInnings[] = []
  for (const inn of earlier) {
    const balls = (await getAllMatchBalls(db, matchId, inn.id)) as unknown as BallEvent[]
    const howOut = new Map(card.batting
      .filter(b => b.innings_id === inn.id && b.match_player_id && b.dismissal_text && !b.not_out)
      .map(b => [b.match_player_id as string, b.dismissal_text as string]))
    const state = computeInningsState(balls, names, { bonusRuns: inn.bonus_runs ?? 0 })
    out.push({
      id: inn.id, number: inn.innings_number, side: inn.batting_side as TeamSide,
      card: localScorecard(state, name, b => howOut.get(b.dismissed_player_id ?? '') ?? dismissalShortText(b, name), balls),
    })
  }
  return out
}

function InningsCard({ label, card }: { label: string; card: LocalInningsCard }) {
  const e = card.extras
  return (
    <section className="scp-innings" aria-label={label}>
      <h3 className="scp-head"><span>{label}</span><span className="scp-total">{card.total}</span></h3>
      <table className="scp-table">
        <thead><tr><th scope="col">Batter</th><th scope="col">R</th><th scope="col">B</th><th scope="col">4s</th><th scope="col">6s</th></tr></thead>
        <tbody>
          {card.batting.map((b, i) => (
            <tr key={i}>
              <td><div className="scp-name">{b.name}</div><div className="scp-how">{b.howOut}</div></td>
              <td className="scp-num">{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="scp-line">
        <span className="scp-label">Extras</span>{' '}
        {e.total} (b {e.bye}, lb {e.leg_bye}, wd {e.wide}, nb {e.no_ball}{e.penalty > 0 ? `, pen ${e.penalty}` : ''})
      </div>
      {card.fow.length > 0 && (
        <div className="scp-line"><span className="scp-label">Fall of wickets</span>{' '}
          {card.fow.map((f, i) => <span key={i} className="scp-item">{f}</span>)}
        </div>
      )}
      {card.partnerships.length > 0 && (
        <div className="scp-line"><span className="scp-label">Partnerships</span>{' '}
          {card.partnerships.map((p, i) => <span key={i} className="scp-item">{p}</span>)}
        </div>
      )}
      <table className="scp-table">
        <thead><tr><th scope="col">Bowler</th><th scope="col">O</th><th scope="col">M</th><th scope="col">R</th><th scope="col">W</th></tr></thead>
        <tbody>
          {card.bowling.map((b, i) => (
            <tr key={i}>
              <td><div className="scp-name">{b.name}</div></td>
              <td>{b.overs}</td><td>{b.maidens}</td><td>{b.runs}</td><td className="scp-num">{b.wickets}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/**
 * Both innings without leaving the scorer. The current innings is the scorer's own state; earlier innings are one
 * read (only when online, cached for the session). It never touches the scoring lock or calls an RPC.
 * `dialog`: full-height modal (phones, upright or sideways), closed by ✕, Escape or a swipe down on its header;
 * `tab`: inline in the left column (tablet sideways).
 */
export default function ScorecardPanel({ matchId, currentInningsId, current, currentLabel, online, variant, onClose, sideName }: Props) {
  const key = `${matchId}:${currentInningsId ?? ''}`
  // Re-renders once a read lands; the cache itself is the source (it survives closing the dialog).
  const [, setLoadedKey] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const earlier = earlierCache.get(key) ?? null
  const dragFrom = useRef<number | null>(null)

  useEffect(() => {
    if (!online || earlierCache.has(key)) return
    let cancelled = false
    loadEarlier(matchId, currentInningsId)
      .then(innings => {
        earlierCache.set(key, innings)
        if (!cancelled) { setLoadedKey(key); setFailed(null) }
      })
      .catch(() => { if (!cancelled) setFailed(key) })
    return () => { cancelled = true }
  }, [online, key, matchId, currentInningsId])

  const body = (
    <div className="scp-body">
      <style>{`
        .scp-body { padding: 8px 16px 16px; color: var(--text); font-size: var(--sf-body, 14px); }
        .scp-innings { margin-bottom: 18px; }
        .scp-head {
          display: flex; justify-content: space-between; gap: 8px; margin: 8px 0 6px;
          font-family: var(--font-display); font-size: var(--sf-stat, 16px); font-weight: 800; color: rgb(var(--c-ink-strong));
        }
        .scp-total { color: var(--accent-text); white-space: nowrap; }
        .scp-table { width: 100%; border-collapse: collapse; margin-bottom: 8px; table-layout: fixed; }
        .scp-table th { font-size: var(--sf-label, 11px); color: var(--dim); text-transform: uppercase; letter-spacing: 0.06em;
          font-weight: 600; text-align: right; padding: 4px 4px; width: 36px; }
        .scp-table th:first-child { text-align: left; width: auto; }
        .scp-table td { text-align: right; padding: 5px 4px; border-top: 1px solid var(--border); vertical-align: top;
          font-variant-numeric: tabular-nums; }
        .scp-table td:first-child { text-align: left; }
        .scp-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .scp-how { font-size: var(--sf-small, 12px); color: var(--muted); }
        .scp-num { font-weight: 700; color: rgb(var(--c-ink-strong)); }
        .scp-line { font-size: var(--sf-small, 12px); color: var(--text); margin: 6px 0; line-height: 1.6; }
        .scp-label { color: var(--dim); text-transform: uppercase; letter-spacing: 0.06em; font-size: var(--sf-label, 11px); margin-right: 4px; }
        .scp-item { margin-right: 12px; white-space: nowrap; }
        .scp-note { font-size: var(--sf-small, 12px); color: var(--muted); margin: 4px 0 12px; }
      `}</style>
      {(earlier ?? []).map(inn => (
        <InningsCard key={inn.id} label={`Innings ${inn.number}${sideName ? ` · ${sideName(inn.side)}` : ''}`} card={inn.card} />
      ))}
      <InningsCard label={currentLabel} card={current} />
      {!earlier && !online && <p className="scp-note">Full scorecard needs a connection</p>}
      {!earlier && online && failed !== key && <p className="scp-note" role="status">Loading earlier innings…</p>}
      {!earlier && online && failed === key && <p className="scp-note">Couldn&apos;t load the earlier innings. Showing this innings only.</p>}
    </div>
  )

  if (variant === 'tab') return body

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 800, background: 'rgba(0,0,0,0.7)' }} onClick={onClose}>
      <DialogFrame
        label="Scorecard"
        onClose={onClose}
        style={{
          position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
          background: 'var(--surface)', outline: 'none', maxWidth: 720, margin: '0 auto',
        }}
      >
        <div onClick={e => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
          <div
            data-testid="scorecard-header"
            onPointerDown={e => {
              // Captured so the release still lands here when the finger has moved below the header.
              if ((e.target as HTMLElement).closest('button')) return
              dragFrom.current = e.clientY
              e.currentTarget.setPointerCapture?.(e.pointerId)
            }}
            onPointerUp={e => {
              const from = dragFrom.current
              dragFrom.current = null
              if (from != null && e.clientY - from >= SWIPE_CLOSE_PX) onClose?.()
            }}
            onPointerCancel={() => { dragFrom.current = null }}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 8px 4px 16px', borderBottom: '1px solid var(--border)', flex: 'none', touchAction: 'none' }}
          >
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 18, color: 'rgb(var(--c-ink-strong))' }}>Scorecard</h2>
            <button
              type="button" onClick={onClose} aria-label="Close scorecard"
              style={{ minWidth: 44, minHeight: 44, background: 'none', border: 'none', color: 'var(--muted)', fontSize: 22, cursor: 'pointer' }}
            >✕</button>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>{body}</div>
        </div>
      </DialogFrame>
    </div>
  )
}
