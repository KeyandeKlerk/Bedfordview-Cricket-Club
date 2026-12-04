'use client'
import { useMemo, useState } from 'react'
import type { MatchPlayer } from '@/lib/cricket/types'
import type { OppositionPlayerOption } from '@/lib/db/cricket'

/** A player already in this side's draft XI (re-entering setup). */
export type OppositionPick = { opposition_player_id: string | null; name: string }

interface Props {
  matchId: string
  oppSide: 'home' | 'away'
  /** Players per side (matches.xi_size); the server requires exactly this many. */
  xiSize?: number
  /** The opponent's player list from earlier matches (empty the first time we play them). */
  list: OppositionPlayerOption[]
  /** Current XI (batting order) when re-entering setup. */
  initialPicks?: OppositionPick[]
  /** Setup is client-side: the XI is sent with the toss by start_match (or amend_match_setup) at the end. */
  /** shortSide: the side plays with fewer than xi_size (start_match {short_side: true}). */
  onComplete: (drafts: MatchPlayer[], shortSide: boolean) => void
  /** Re-entering setup for a side already sent as short. */
  initialShortSide?: boolean
}

const SEARCH_FROM = 15
const key = (name: string) => name.trim().toLowerCase()

export default function SetupOppXi({ matchId, oppSide, xiSize = 11, list, initialPicks, initialShortSide = false, onComplete }: Props) {
  const listIds = useMemo(() => new Set(list.map(p => p.id)), [list])
  const [picked, setPicked] = useState<string[]>(() =>
    (initialPicks ?? []).flatMap(p => (p.opposition_player_id && listIds.has(p.opposition_player_id) ? [p.opposition_player_id] : [])))
  const [names, setNames] = useState<string[]>(() => {
    // A pick whose entry is not on this device's list is kept as a typed name (the server matches it by name).
    const typed = (initialPicks ?? []).filter(p => !p.opposition_player_id || !listIds.has(p.opposition_player_id)).map(p => p.name)
    if (typed.length) return typed
    if (initialPicks?.length) return list.length ? [''] : []
    return list.length ? [''] : Array.from({ length: xiSize }, () => '')
  })
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [shortSide, setShortSide] = useState(initialShortSide)

  // The XI: ticked players in tick order, then typed names. A typed name on the list counts as that player; a name
  // already in the XI is not counted twice (the server would refuse the same person twice).
  const xi = useMemo(() => {
    const byKey = new Map(list.map(p => [key(p.name), p]))
    const byId = new Map(list.map(p => [p.id, p]))
    const out: OppositionPick[] = picked.flatMap(id => (byId.has(id) ? [{ opposition_player_id: id, name: byId.get(id)!.name }] : []))
    const seen = new Set(out.map(p => key(p.name)))
    for (const raw of names) {
      const k = key(raw)
      if (!k || seen.has(k)) continue
      seen.add(k)
      const hit = byKey.get(k)
      out.push(hit ? { opposition_player_id: hit.id, name: hit.name } : { opposition_player_id: null, name: raw.trim() })
    }
    return out
  }, [list, picked, names])

  const count = xi.length
  // A full side is exactly xi_size; a short side 2 to xi_size (never more).
  const countOk = shortSide ? count >= 2 && count <= xiSize : count === xiSize
  const q = key(search)
  const shown = q ? list.filter(p => key(p.name).includes(q)) : list

  function toggle(id: string) {
    setPicked(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
    setError(null)
  }
  function updateName(i: number, val: string) { setNames(prev => prev.map((n, idx) => idx === i ? val : n)) }
  function addRow() { setNames(prev => [...prev, '']) }
  function removeRow(i: number) { setNames(prev => prev.filter((_, idx) => idx !== i)) }

  function handleConfirm() {
    if (!countOk) { setError(shortSide ? `Pick 2 to ${xiSize} players (${count} so far).` : `Pick exactly ${xiSize} players (${count} so far).`); return }
    if (xi.some(p => p.name.length > 100)) { setError('Names can be at most 100 characters.'); return }
    setError(null)
    onComplete(xi.map((p, i) => ({
      id: `draft-${oppSide}-${i + 1}`,
      match_id: matchId,
      player_id: null,
      opposition_name: p.name,
      opposition_player_id: p.opposition_player_id,
      side: oppSide,
      batting_position: i + 1,
      actual_batting_position: null,
      is_captain: false,
      is_keeper: false,
    })), shortSide)
  }

  const sectionLabel = { fontSize: 12, color: 'var(--muted)', textTransform: 'uppercase' as const, letterSpacing: '0.06em', margin: '4px 0 8px' }

  return (
    <div style={{ paddingTop: 'var(--nav-h)', maxWidth: 480, margin: '0 auto', padding: '60px 24px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 12, marginBottom: 20 }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(22px, 7.5vw, 28px)', fontWeight: 900, textTransform: 'uppercase', margin: 0, overflowWrap: 'anywhere' }}>
          Opposition XI
        </h2>
        {count > 0 && (
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, color: 'var(--lime)' }}>{count}/{xiSize}</span>
        )}
      </div>

      {list.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <p style={sectionLabel}>From previous matches</p>
          {list.length > SEARCH_FROM && (
            <input className="input" style={{ width: '100%', padding: '10px 12px', marginBottom: 8 }}
              placeholder="Search opposition..." aria-label="Search opposition players"
              value={search} onChange={e => setSearch(e.target.value)} />
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {shown.map(p => (
              <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, cursor: 'pointer', fontSize: 15 }}>
                <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)}
                  style={{ accentColor: 'var(--lime)', width: 18, height: 18, flexShrink: 0 }} />
                <span style={{ overflowWrap: 'anywhere' }}>{p.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {list.length > 0 && <p style={sectionLabel}>New players</p>}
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
        {`Confirm (${count}/${xiSize}) →`}
      </button>
    </div>
  )
}
