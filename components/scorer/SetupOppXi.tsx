'use client'
import { useState } from 'react'
import type { MatchPlayer } from '@/lib/cricket/types'

interface Props {
  matchId: string
  oppSide: 'home' | 'away'
  /** Players per side (matches.xi_size); the server requires exactly this many. */
  xiSize?: number
  /** Current names (batting order) when re-entering setup. */
  initialNames?: string[]
  /** Setup is client-side: the XI is sent with the toss by start_match (or amend_match_setup) at the end. */
  /** shortSide: the side plays with fewer than xi_size (start_match {short_side: true}). */
  onComplete: (drafts: MatchPlayer[], shortSide: boolean) => void
  /** Re-entering setup for a side already sent as short. */
  initialShortSide?: boolean
}

export default function SetupOppXi({ matchId, oppSide, xiSize = 11, initialNames, initialShortSide = false, onComplete }: Props) {
  const [names, setNames] = useState<string[]>(() =>
    initialNames?.length ? initialNames : Array.from({ length: xiSize }, () => ''))
  const [error, setError]   = useState<string | null>(null)
  const [shortSide, setShortSide] = useState(initialShortSide)

  const filled = names.filter(n => n.trim())
  // A full side is exactly xi_size; a short side 2 to xi_size (never more).
  const countOk = shortSide ? filled.length >= 2 && filled.length <= xiSize : filled.length === xiSize

  function updateName(i: number, val: string) {
    setNames(prev => prev.map((n, idx) => idx === i ? val : n))
  }

  function addRow() { setNames(prev => [...prev, '']) }
  function removeRow(i: number) { setNames(prev => prev.filter((_, idx) => idx !== i)) }

  function handleConfirm() {
    if (!countOk) { setError(shortSide ? `Enter 2 to ${xiSize} player names (${filled.length} entered).` : `Enter exactly ${xiSize} player names (${filled.length} entered).`); return }
    if (filled.some(n => n.trim().length > 100)) { setError('Names can be at most 100 characters.'); return }
    setError(null)
    onComplete(filled.map((name, i) => ({
      id: `draft-${oppSide}-${i + 1}`,
      match_id: matchId,
      player_id: null,
      opposition_name: name.trim(),
      side: oppSide,
      batting_position: i + 1,
      actual_batting_position: null,
      is_captain: false,
      is_keeper: false,
    })), shortSide)
  }

  return (
    <div style={{ paddingTop: 'var(--nav-h)', maxWidth: 480, margin: '0 auto', padding: '60px 24px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 12, marginBottom: 20 }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(22px, 7.5vw, 28px)', fontWeight: 900, textTransform: 'uppercase', margin: 0, overflowWrap: 'anywhere' }}>
          Opposition XI
        </h2>
        {filled.length > 0 && (
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, color: 'var(--lime)' }}>{filled.length}/{xiSize}</span>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
        {names.map((name, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ color: 'var(--dim)', fontSize: 13, width: 22, textAlign: 'right', flexShrink: 0 }}>{i + 1}.</span>
            <input
              className="input"
              style={{ flex: 1, padding: '11px 12px' }}
              aria-label={`Opponent player ${i + 1}`} placeholder={`Player ${i + 1}`}
              value={name}
              onChange={e => updateName(i, e.target.value)}
            />
            {names.length > 1 && (
              <button
                onClick={() => removeRow(i)}
                style={{ background: 'none', border: 'none', color: 'var(--dim)', cursor: 'pointer', fontSize: 20, lineHeight: 1, padding: '0', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, borderRadius: 8 }}
                aria-label={`Remove player ${i + 1}`}
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--muted)', marginBottom: 12, cursor: 'pointer' }}>
        <input type="checkbox" data-testid="short-side" checked={shortSide} onChange={e => { setShortSide(e.target.checked); setError(null) }}
          style={{ accentColor: 'var(--lime)', width: 18, height: 18 }} />
        Short side (fewer than {xiSize} players, at least 2)
      </label>

      <button className="btn btn-ghost" onClick={addRow} style={{ fontSize: 13, marginBottom: 20 }}>+ Add player</button>

      {error && <p style={{ color: 'var(--red)', fontSize: 13, marginBottom: 8 }}>{error}</p>}
      <button className="btn btn-primary" disabled={!countOk}
        style={{ width: '100%', justifyContent: 'center', padding: 14, fontSize: 16 }}
        onClick={handleConfirm}>
        {`Confirm (${filled.length}/${xiSize}) →`}
      </button>
    </div>
  )
}
