'use client'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { byFirstName, pickKey } from './pickKey'
import type { MatchPlayer } from '@/lib/cricket/types'
import type { OppositionPlayerOption } from '@/lib/db/cricket'

/** A player already in this side's draft XI (re-entering setup). */
export type OppositionPick = { opposition_player_id: string | null; firstName: string; lastName: string }
/** A typed row; `id` keeps a saved player's list entry (re-entering after the match started) until the names change. */
type NewRow = { first: string; last: string; id?: string | null }

/** 'Mary Ann Smith' → first 'Mary Ann', surname 'Smith' (a saved row only has the full name). */
export function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/)
  const lastName = parts.pop() ?? ''
  return { firstName: parts.join(' '), lastName }
}

interface Props {
  matchId: string
  oppSide: 'home' | 'away'
  /** Players per side (matches.xi_size); the server requires exactly this many. */
  xiSize?: number
  /** The opponent's player list from earlier matches (empty the first time we play them). */
  list: OppositionPlayerOption[]
  /** Current XI (batting order) when re-entering setup. */
  initialPicks?: OppositionPick[]
  /** The current XI (batting order) and short-side flag, after every change and once on mount. */
  onChange: (state: { drafts: MatchPlayer[]; shortSide: boolean }) => void
  /** Captain/keeper marks by pickKey, shown after a ticked player's name. */
  marks?: Record<string, string>
  /** @deprecated transitional: the old stand-alone step with its own Confirm (removed with the team setup screen). */
  onComplete?: (drafts: MatchPlayer[], shortSide: boolean) => void
  /** Re-entering setup for a side already sent as short. */
  initialShortSide?: boolean
}

const SEARCH_FROM = 15
export const NAME_TOO_LONG = 'First names and surnames can be at most 50 characters.'
/** Every first name and surname fits the server's 50-character limit. */
export function oppDraftsValid(drafts: MatchPlayer[]): boolean {
  return drafts.every(d => (d.opposition_first_name ?? '').length <= 50 && (d.opposition_last_name ?? '').length <= 50)
}
const key = (first: string, last: string) => `${first.trim().toLowerCase()}|${last.trim().toLowerCase()}`
const blank = (): NewRow => ({ first: '', last: '' })

export default function SetupOppXi({ matchId, oppSide, xiSize = 11, list, initialPicks, initialShortSide = false, onChange, marks = {}, onComplete }: Props) {
  const listIds = useMemo(() => new Set(list.map(p => p.id)), [list])
  const [picked, setPicked] = useState<string[]>(() =>
    (initialPicks ?? []).flatMap(p => (p.opposition_player_id && listIds.has(p.opposition_player_id) ? [p.opposition_player_id] : [])))
  const [rows, setRows] = useState<NewRow[]>(() => {
    // A pick whose entry is not on this device's list is kept as typed names (the server matches it by name).
    const typed = (initialPicks ?? []).filter(p => !p.opposition_player_id || !listIds.has(p.opposition_player_id))
      .map(p => ({ first: p.firstName, last: p.lastName, id: p.opposition_player_id }))
    if (typed.length) return typed
    if (initialPicks?.length) return list.length ? [blank()] : []
    return list.length ? [blank()] : Array.from({ length: xiSize }, blank)
  })
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [shortSide, setShortSide] = useState(initialShortSide)

  // The XI: ticked players in tick order, then typed players (first name and surname both needed). A typed player on
  // the list counts as that player; someone already in the XI is not counted twice (the server would refuse it).
  const xi = useMemo(() => {
    const asPick = (p: OppositionPlayerOption): OppositionPick => ({ opposition_player_id: p.id, firstName: p.firstName, lastName: p.lastName })
    const byKey = new Map(list.map(p => [key(p.firstName, p.lastName), p]))
    const byId = new Map(list.map(p => [p.id, p]))
    const out: OppositionPick[] = picked.flatMap(id => (byId.has(id) ? [asPick(byId.get(id)!)] : []))
    const seen = new Set(out.map(p => key(p.firstName, p.lastName)))
    const dupes = new Set<number>()
    const rowKeys = new Map<number, string>()
    rows.forEach((r, i) => {
      if (!r.first.trim() || !r.last.trim()) return
      const k = key(r.first, r.last)
      if (seen.has(k)) { dupes.add(i); return }
      seen.add(k)
      const hit = byKey.get(k)
      const pick = hit ? asPick(hit) : { opposition_player_id: r.id ?? null, firstName: r.first.trim(), lastName: r.last.trim() }
      out.push(pick)
      rowKeys.set(i, pickKey({ player_id: null, opposition_player_id: pick.opposition_player_id, opposition_name: `${pick.firstName} ${pick.lastName}` }))
    })
    return { picks: out, dupes, rowKeys }
  }, [list, picked, rows])

  const count = xi.picks.length
  // A full side is exactly xi_size; a short side 2 to xi_size (never more).
  const countOk = shortSide ? count >= 2 && count <= xiSize : count === xiSize
  const q = search.trim().toLowerCase()
  const shown = (q ? list.filter(p => p.name.toLowerCase().includes(q)) : [...list])
    .sort((a, b) => byFirstName({ first: a.firstName, last: a.lastName }, { first: b.firstName, last: b.lastName }))

  function toggle(id: string) {
    setPicked(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
    setError(null)
  }
  // Changing a saved player's names makes them a typed player again (matched by name on the server).
  function updateRow(i: number, patch: Partial<NewRow>) { setRows(prev => prev.map((r, idx) => idx === i ? { ...r, ...patch, id: null } : r)) }
  function addRow() { setRows(prev => [...prev, blank()]) }
  function removeRow(i: number) { setRows(prev => prev.filter((_, idx) => idx !== i)) }

  const drafts = useMemo<MatchPlayer[]>(() => xi.picks.map((p, i) => ({
      id: `draft-${oppSide}-${i + 1}`,
      match_id: matchId,
      player_id: null,
      opposition_name: `${p.firstName} ${p.lastName}`,
      opposition_first_name: p.firstName,
      opposition_last_name: p.lastName,
      opposition_player_id: p.opposition_player_id,
      side: oppSide,
      batting_position: i + 1,
      actual_batting_position: null,
      is_captain: false,
      is_keeper: false,
    })), [xi, matchId, oppSide])

  const onChangeRef = useRef(onChange)
  useEffect(() => { onChangeRef.current = onChange })
  useEffect(() => { onChangeRef.current({ drafts, shortSide }) }, [drafts, shortSide])

  function handleConfirm() {
    if (!countOk) { setError(shortSide ? `Pick 2 to ${xiSize} players (${count} so far).` : `Pick exactly ${xiSize} players (${count} so far).`); return }
    if (!oppDraftsValid(drafts)) { setError(NAME_TOO_LONG); return }
    setError(null)
    onComplete?.(drafts, shortSide)
  }

  const sectionLabel = { fontSize: 12, color: 'var(--muted)', textTransform: 'uppercase' as const, letterSpacing: '0.06em', margin: '4px 0 8px' }

  const legacy = !!onComplete
  return (
    <div style={legacy ? { paddingTop: 'var(--nav-h)', maxWidth: 480, margin: '0 auto', padding: '60px 24px' } : undefined}>
      {legacy && <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 12, marginBottom: 20 }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(22px, 7.5vw, 28px)', fontWeight: 900, textTransform: 'uppercase', margin: 0, overflowWrap: 'anywhere' }}>
          Opposition XI
        </h2>
        {count > 0 && (
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, color: 'var(--lime)' }}>{count}/{xiSize}</span>
        )}
      </div>}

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
                {picked.includes(p.id) && marks[p.id] && <span aria-hidden style={{ color: 'var(--gold)', fontSize: 12, fontWeight: 700 }}>{marks[p.id]}</span>}
              </label>
            ))}
          </div>
        </div>
      )}

      {list.length > 0 && <p style={sectionLabel}>New players</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
        {rows.map((r, i) => (
          <Fragment key={i}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ color: 'var(--dim)', fontSize: 13, width: 22, textAlign: 'right', flexShrink: 0 }}>{i + 1}.</span>
            <input
              className="input"
              style={{ flex: 1, minWidth: 0, padding: '11px 10px' }}
              aria-label={`First name of new player ${i + 1}`} placeholder="First name"
              autoCapitalize="words" autoComplete="off"
              value={r.first}
              onChange={e => updateRow(i, { first: e.target.value })}
            />
            <input
              className="input"
              style={{ flex: 1, minWidth: 0, padding: '11px 10px' }}
              aria-label={`Surname of new player ${i + 1}`} placeholder="Surname"
              autoCapitalize="words" autoComplete="off"
              value={r.last}
              onChange={e => updateRow(i, { last: e.target.value })}
            />
            {xi.rowKeys.has(i) && marks[xi.rowKeys.get(i)!] && (
              <span aria-hidden style={{ color: 'var(--gold)', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{marks[xi.rowKeys.get(i)!]}</span>
            )}
            {rows.length > 1 && (
              <button
                onClick={() => removeRow(i)}
                style={{ background: 'none', border: 'none', color: 'var(--dim)', cursor: 'pointer', fontSize: 20, lineHeight: 1, padding: '0', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, borderRadius: 8 }}
                aria-label={`Remove player ${i + 1}`}
              >
                ×
              </button>
            )}
          </div>
          {xi.dupes.has(i) && (
            <p style={{ color: 'var(--muted)', fontSize: 12, margin: '0 0 0 28px' }}>{r.first.trim()} {r.last.trim()} is already in the XI.</p>
          )}
          </Fragment>
        ))}
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--muted)', marginBottom: 12, cursor: 'pointer' }}>
        <input type="checkbox" data-testid="short-side" checked={shortSide} onChange={e => { setShortSide(e.target.checked); setError(null) }}
          style={{ accentColor: 'var(--lime)', width: 18, height: 18 }} />
        Short side (fewer than {xiSize} players, at least 2)
      </label>

      <button className="btn btn-ghost" onClick={addRow} style={{ fontSize: 13, marginBottom: 20 }}>+ Add player</button>

      {legacy && error && <p style={{ color: 'var(--red)', fontSize: 13, marginBottom: 8 }}>{error}</p>}
      {legacy && <button className="btn btn-primary" disabled={!countOk}
        style={{ width: '100%', justifyContent: 'center', padding: 14, fontSize: 16 }}
        onClick={handleConfirm}>
        {`Confirm (${count}/${xiSize}) →`}
      </button>}
    </div>
  )
}
