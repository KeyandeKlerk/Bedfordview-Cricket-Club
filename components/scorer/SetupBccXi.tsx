'use client'
import { useClub } from '@/components/layout/SessionProvider'
import { useEffect, useMemo, useRef, useState } from 'react'
import { byFirstName } from './pickKey'
import type { MatchPlayer } from '@/lib/cricket/types'

interface AvailablePlayer {
  id: string
  first_name: string
  last_name: string
  _preselected?: boolean
  _position?: number
}

interface Props {
  matchId: string
  ourSide: 'home' | 'away'
  availablePlayers: AvailablePlayer[]
  /** Players per side (matches.xi_size); the server requires exactly this many. */
  xiSize?: number
  /** Current XI (player ids in batting order) when re-entering setup; else the coach's selection. */
  initialPlayerIds?: string[]
  /** The current XI (batting order) and short-side flag, after every change and once on mount. */
  onChange: (state: { drafts: MatchPlayer[]; shortSide: boolean }) => void
  /** Captain/keeper marks by player id, shown after a ticked player's name. */
  marks?: Record<string, string>
  /** @deprecated transitional: the old stand-alone step with its own Confirm (removed with the team setup screen). */
  onComplete?: (drafts: MatchPlayer[], shortSide: boolean) => void
  /** Re-entering setup for a side already sent as short. */
  initialShortSide?: boolean
}

export default function SetupBccXi({ matchId, ourSide, availablePlayers, xiSize = 11, initialPlayerIds, initialShortSide = false, onChange, marks = {}, onComplete }: Props) {
  const { shortName } = useClub()
  const isPrePopulated = !initialPlayerIds?.length && availablePlayers.some(p => p._preselected)

  const initialSelected = new Set(
    initialPlayerIds?.length
      ? initialPlayerIds
      : availablePlayers
          .filter(p => p._preselected)
          .sort((a, b) => (a._position ?? 99) - (b._position ?? 99))
          .map(p => p.id)
  )

  const [search, setSearch]     = useState('')
  const [selected, setSelected] = useState<Set<string>>(initialSelected)
  const [error, setError]       = useState<string | null>(null)
  const [shortSide, setShortSide] = useState(initialShortSide)
  // A full side is exactly xi_size; a short side 2 to xi_size (never more).
  const countOk = shortSide ? selected.size >= 2 && selected.size <= xiSize : selected.size === xiSize

  const filtered = availablePlayers
    .filter(p => `${p.first_name} ${p.last_name}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => byFirstName({ first: a.first_name, last: a.last_name }, { first: b.first_name, last: b.last_name }))

  function toggle(id: string) {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  // The XI in batting order (the list is shown alphabetically; the order ticked is the batting order).
  const drafts = useMemo<MatchPlayer[]>(() => {
    // Batting order: the current XI / coach's order first, then players added here in the order picked.
    const ordered = initialPlayerIds?.length
      ? initialPlayerIds.filter(id => selected.has(id))
      : availablePlayers
          .filter(p => p._preselected && selected.has(p.id))
          .sort((a, b) => (a._position ?? 99) - (b._position ?? 99))
          .map(p => p.id)
    const orderedIds = [...ordered, ...Array.from(selected).filter(id => !ordered.includes(id))]

    return orderedIds.map((playerId, i) => ({
      id: `draft-${ourSide}-${i + 1}`,
      match_id: matchId,
      player_id: playerId,
      opposition_name: null,
      side: ourSide,
      batting_position: i + 1,
      actual_batting_position: null,
      is_captain: false,
      is_keeper: false,
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial order props are fixed for the screen's life
  }, [selected, matchId, ourSide])

  const onChangeRef = useRef(onChange)
  useEffect(() => { onChangeRef.current = onChange })
  useEffect(() => { onChangeRef.current({ drafts, shortSide }) }, [drafts, shortSide])

  function handleConfirm() {
    if (!countOk) { setError(shortSide ? `Select 2 to ${xiSize} players (${selected.size} selected).` : `Select exactly ${xiSize} players (${selected.size} selected).`); return }
    setError(null)
    onComplete?.(drafts, shortSide)
  }

  const legacy = !!onComplete
  return (
    <div style={legacy ? { paddingTop: 'var(--nav-h)', maxWidth: 560, margin: '0 auto', padding: '60px 24px' } : undefined}>
      {legacy && <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 12, marginBottom: isPrePopulated ? 8 : 20 }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(22px, 7.5vw, 28px)', fontWeight: 900, textTransform: 'uppercase', margin: 0, overflowWrap: 'anywhere' }}>
          {shortName} XI
        </h2>
        {selected.size > 0 && (
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, color: 'var(--lime)' }}>{selected.size}/{xiSize}</span>
        )}
      </div>}

      {isPrePopulated && (
        <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16, lineHeight: 1.5 }}>
          Pre-selected from coach&apos;s XI. Uncheck a player to replace them.
        </p>
      )}

      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--muted)', marginBottom: 12, cursor: 'pointer' }}>
        <input type="checkbox" data-testid="short-side" checked={shortSide} onChange={e => { setShortSide(e.target.checked); setError(null) }}
          style={{ accentColor: 'var(--lime)', width: 18, height: 18 }} />
        Short side (fewer than {xiSize} players, at least 2)
      </label>

      <input
        className="input"
        style={{ marginBottom: 12 }}
        aria-label="Search players" placeholder="Search players..."
        value={search}
        onChange={e => setSearch(e.target.value)}
        autoFocus={legacy}
      />

      <div style={{ maxHeight: 420, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, marginBottom: 16 }}>
        {filtered.length === 0 ? (
          <div style={{ padding: 20, color: 'var(--muted)', textAlign: 'center', fontSize: 14 }}>No players found.</div>
        ) : (
          filtered.map(p => {
            const isSelected = selected.has(p.id)
            return (
              <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px', minHeight: 52, cursor: 'pointer', borderBottom: '1px solid var(--border)', background: isSelected ? 'rgba(59,130,246,0.08)' : 'transparent', touchAction: 'manipulation' }}>
                <input type="checkbox" checked={isSelected} onChange={() => toggle(p.id)} style={{ accentColor: 'var(--lime)', width: 20, height: 20, flexShrink: 0 }} />
                <span style={{ fontWeight: isSelected ? 700 : 400, color: isSelected ? 'var(--text)' : 'var(--muted)', fontSize: 15 }}>
                  {p.first_name} {p.last_name}
                </span>
                {isSelected && marks[p.id] && <span aria-hidden style={{ color: 'var(--gold)', fontSize: 12, fontWeight: 700 }}>{marks[p.id]}</span>}
                {isSelected && <span aria-hidden style={{ marginLeft: 'auto', color: 'var(--lime)', fontSize: 16, flexShrink: 0 }}>✓</span>}
              </label>
            )
          })
        )}
      </div>

      {legacy && error && <p style={{ color: 'var(--red)', fontSize: 13, marginBottom: 8 }}>{error}</p>}
      {legacy && <button className="btn btn-primary" disabled={!countOk}
        style={{ width: '100%', justifyContent: 'center', padding: 14, fontSize: 16 }}
        onClick={handleConfirm}>
        {`Confirm Squad (${selected.size}/${xiSize}) →`}
      </button>}
    </div>
  )
}
