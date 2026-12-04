'use client'
import { useCallback, useState } from 'react'
import type { MatchPlayer } from '@/lib/cricket/types'
import type { OppositionPlayerOption } from '@/lib/db/cricket'
import SetupBccXi from './SetupBccXi'
import SetupOppXi, { oppDraftsValid, type OppositionPick } from './SetupOppXi'
import { byFirstName, pickKey, type Mark } from './pickKey'

type Side = 'home' | 'away'
type SideState = { drafts: MatchPlayer[]; shortSide: boolean }
type Flags = Partial<Record<Side, string>>

interface AvailablePlayer { id: string; first_name: string; last_name: string; _preselected?: boolean; _position?: number }

interface Props {
  matchId: string
  ourSide: Side
  ourName: string
  oppName: string
  /** Players per side (matches.xi_size). */
  xiSize: number
  availablePlayers: AvailablePlayer[]
  /** Our current XI (player ids, batting order) when re-entering; else the coach's selection is used. */
  initialOurIds: string[]
  oppositionList: OppositionPlayerOption[]
  initialOppPicks: OppositionPick[]
  initialShortSides: Record<Side, boolean>
  /** Captain, keeper and 12th man per side as pickKeys (re-entering). */
  initialFlags: { captain: Flags; keeper: Flags; twelfth?: Flags }
  /** No write access right now (lock elsewhere, club suspended): everything stays as it is, but nothing can change. */
  readOnly?: boolean
  readOnlyReason?: string
  /** Both XIs with captain/keeper flags (sent later by start_match / amend_match_setup). */
  onComplete: (players: MatchPlayer[], shortSides: Record<Side, boolean>) => void
}

const label: React.CSSProperties = { fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }
const selectStyle = (on: boolean): React.CSSProperties => ({
  width: '100%', minHeight: 44, padding: '10px 10px', background: 'var(--surface)', borderRadius: 8, fontSize: 15,
  border: `1px solid ${on ? 'var(--lime)' : 'var(--border)'}`, color: on ? 'var(--text)' : 'var(--dim)', colorScheme: 'dark',
})

function countOk(n: number, xi: number, short: boolean): boolean {
  return short ? n >= 2 && n <= xi : n === xi
}

/**
 * Team setup: one tab per side, captain and keeper at the top of each tab, then that side's list. Both lists stay
 * mounted while switching tabs (the inactive one is hidden), so nothing is lost. Continue needs both sides complete.
 */
export default function TeamSetup({
  matchId, ourSide, ourName, oppName, xiSize, availablePlayers, initialOurIds, oppositionList, initialOppPicks,
  initialShortSides, initialFlags, readOnly = false, readOnlyReason, onComplete,
}: Props) {
  const oppSide: Side = ourSide === 'home' ? 'away' : 'home'
  const [tab, setTab] = useState<Side>(() => {
    const ours = (initialOurIds.length || availablePlayers.filter(p => p._preselected).length) - (initialFlags.twelfth?.[ourSide] ? 1 : 0)
    return countOk(ours, xiSize, initialShortSides[ourSide]) ? oppSide : ourSide
  })
  const [sides, setSides] = useState<Record<Side, SideState>>({
    home: { drafts: [], shortSide: initialShortSides.home }, away: { drafts: [], shortSide: initialShortSides.away },
  })
  const [captain, setCaptain] = useState<Flags>(initialFlags.captain)
  const [keeper, setKeeper] = useState<Flags>(initialFlags.keeper)
  const [twelfth, setTwelfth] = useState<Flags>(initialFlags.twelfth ?? {})

  // A list reported its XI: keep it, and drop a captain/keeper who is no longer in it.
  const report = useCallback((side: Side, state: SideState) => {
    setSides(prev => ({ ...prev, [side]: state }))
    const keys = new Set(state.drafts.map(pickKey))
    const prune = (prev: Flags) => (prev[side] && !keys.has(prev[side]!) ? { ...prev, [side]: undefined } : prev)
    setCaptain(prune)
    setKeeper(prune)
    setTwelfth(prune)
  }, [])
  const reportOurs = useCallback((s: SideState) => report(ourSide, s), [report, ourSide])
  const reportOpp = useCallback((s: SideState) => report(oppSide, s), [report, oppSide])

  const byId = new Map(availablePlayers.map(p => [p.id, p]))
  const nameParts = (d: MatchPlayer) => {
    const p = d.player_id ? byId.get(d.player_id) : undefined
    return p ? { first: p.first_name, last: p.last_name } : { first: d.opposition_first_name ?? d.opposition_name ?? '', last: d.opposition_last_name ?? '' }
  }
  const nameOf = (d: MatchPlayer) => { const n = nameParts(d); return `${n.first} ${n.last}`.trim() }
  const sideName = (side: Side) => (side === ourSide ? ourName : oppName)

  // The XI proper: everyone ticked except the 12th man.
  const xiOf = (side: Side) => sides[side].drafts.filter(d => pickKey(d) !== twelfth[side])

  function missing(side: Side): string[] {
    const { drafts, shortSide } = sides[side]
    const n = xiOf(side).length
    const parts: string[] = []
    const need = shortSide ? Math.max(0, 2 - n) : Math.max(0, xiSize - n)
    if (need > 0) parts.push(`${need} more player${need === 1 ? '' : 's'}`)
    if (!twelfth[side] && n === xiSize + 1) parts.push('pick the 12th man or untick 1')
    else if (n > xiSize) parts.push(`${n - xiSize} too many`)
    if (side === oppSide && !oppDraftsValid(drafts)) parts.push('names longer than 50 characters')
    if (!captain[side]) parts.push('pick a captain')
    if (!keeper[side]) parts.push('pick a keeper')
    return parts
  }
  const order: Side[] = [ourSide, oppSide]
  const complete = (side: Side) => missing(side).length === 0
  const missingLine = order.filter(s => !complete(s)).map(s => `${sideName(s)}: ${missing(s).join(', ')}`).join(' · ')

  function marksFor(side: Side): Record<string, Mark> {
    const out: Record<string, Mark> = {}
    if (twelfth[side]) out[twelfth[side]!] = 'twelfth'
    const c = captain[side], k = keeper[side]
    if (c) out[c] = 'captain'
    if (k) out[k] = out[k] ? 'both' : 'keeper'
    return out
  }

  function handleContinue() {
    // The XI is renumbered without the 12th man, who goes last with no batting position.
    const flagged = (side: Side) => [
      ...xiOf(side).map((d, i) => ({
        ...d, batting_position: i + 1, is_substitute: false,
        is_captain: pickKey(d) === captain[side], is_keeper: pickKey(d) === keeper[side],
      })),
      ...sides[side].drafts.filter(d => pickKey(d) === twelfth[side]).map(d => ({
        ...d, batting_position: null, is_substitute: true, is_captain: false, is_keeper: false,
      })),
    ]
    onComplete([...flagged(ourSide), ...flagged(oppSide)], { home: sides.home.shortSide, away: sides.away.shortSide } as Record<Side, boolean>)
  }

  function pickers(side: Side) {
    const everyone = [...sides[side].drafts].sort((a, b) => byFirstName(nameParts(a), nameParts(b)))
    const xi = everyone.filter(d => pickKey(d) !== twelfth[side])
    const select = (labelText: string, ariaName: string, placeholder: string, options: MatchPlayer[],
      value: string | undefined, set: (v: string | undefined) => void) => (
      <div style={{ minWidth: 0 }}>
        <div style={label}>{labelText}</div>
        <select aria-label={`${sideName(side)} ${ariaName}`} value={value ?? ''} style={selectStyle(!!value)}
          onChange={e => set(e.target.value || undefined)}>
          <option value="">{placeholder}</option>
          {options.map(d => <option key={pickKey(d)} value={pickKey(d)}>{nameOf(d)}</option>)}
        </select>
      </div>
    )
    const setFlag = (set: (f: (p: Flags) => Flags) => void) => (v: string | undefined) => set(prev => ({ ...prev, [side]: v }))
    // The 12th man can't also be captain or keeper: choosing them clears those.
    const setTwelfthFor = (v: string | undefined) => {
      setTwelfth(prev => ({ ...prev, [side]: v }))
      if (v) {
        setCaptain(prev => (prev[side] === v ? { ...prev, [side]: undefined } : prev))
        setKeeper(prev => (prev[side] === v ? { ...prev, [side]: undefined } : prev))
      }
    }
    // Only offered once a side has more than its XI ticked (or already has a 12th man): no clutter otherwise.
    const showTwelfth = !!twelfth[side] || everyone.length > xiSize
    return (
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
        {select('Captain', 'captain', 'Select…', xi, captain[side], setFlag(setCaptain))}
        {select('Keeper', 'keeper', 'Select…', xi, keeper[side], setFlag(setKeeper))}
        {showTwelfth && (
          <div style={{ gridColumn: '1 / -1' }}>
            {select('12th man (fields only)', '12th man', 'None', everyone, twelfth[side], setTwelfthFor)}
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 560, margin: '0 auto', display: 'flex', flexDirection: 'column', minHeight: 'calc(100dvh - 45px)' }}>
      <div role="tablist" aria-label="Teams" style={{ display: 'flex', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
        {order.map(side => {
          const on = tab === side
          return (
            <button key={side} role="tab" id={`team-tab-${side}`} aria-selected={on} aria-controls={`team-panel-${side}`}
              onClick={() => setTab(side)}
              style={{
                flex: 1, minWidth: 0, minHeight: 48, padding: '10px 6px', background: 'none', border: 'none',
                borderBottom: on ? '3px solid var(--blue-mid)' : '3px solid transparent',
                color: on ? 'var(--text)' : 'var(--muted)', fontWeight: 700, fontSize: 14, cursor: 'pointer',
                display: 'flex', justifyContent: 'center', alignItems: 'center', whiteSpace: 'nowrap',
              }}>
              {/* Only the name shortens; the count and ✓ always show. */}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{sideName(side)}</span>
              {' '}
              <span style={{ flexShrink: 0, marginLeft: 4 }}>{`${xiOf(side).length}/${xiSize}`}</span>
              {complete(side) && <span style={{ color: 'var(--green, #22c55e)', flexShrink: 0 }}>{' ✓'}</span>}
            </button>
          )
        })}
      </div>

      {/* Read-only keeps the lists mounted (nothing typed or ticked is lost if the lock comes back), just disabled. */}
      <fieldset disabled={readOnly} style={{ flex: 1, padding: '16px 16px 8px', margin: 0, border: 'none', minWidth: 0 }}>
        <div role="tabpanel" id={`team-panel-${ourSide}`} aria-labelledby={`team-tab-${ourSide}`} hidden={tab !== ourSide}>
          {pickers(ourSide)}
          <SetupBccXi matchId={matchId} ourSide={ourSide} xiSize={xiSize} availablePlayers={availablePlayers}
            initialPlayerIds={initialOurIds} initialShortSide={initialShortSides[ourSide]}
            marks={marksFor(ourSide)} onChange={reportOurs} />
        </div>
        <div role="tabpanel" id={`team-panel-${oppSide}`} aria-labelledby={`team-tab-${oppSide}`} hidden={tab !== oppSide}>
          {pickers(oppSide)}
          <SetupOppXi matchId={matchId} oppSide={oppSide} xiSize={xiSize} list={oppositionList}
            initialPicks={initialOppPicks} initialShortSide={initialShortSides[oppSide]}
            marks={marksFor(oppSide)} onChange={reportOpp} />
        </div>
      </fieldset>

      <div style={{
        position: 'sticky', bottom: 0, flexShrink: 0, padding: '10px 16px max(14px, env(safe-area-inset-bottom))',
        borderTop: '1px solid var(--border)', background: 'rgba(5,12,26,0.96)',
      }}>
        {readOnly ? (
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: 0, textAlign: 'center' }}>{readOnlyReason ?? 'Read-only.'}</p>
        ) : (
          <>
            {missingLine && <p style={{ fontSize: 12, color: 'var(--muted)', margin: '0 0 8px', lineHeight: 1.4 }}>{missingLine}</p>}
            <button className="btn btn-primary" disabled={!!missingLine} onClick={handleContinue}
              style={{ width: '100%', justifyContent: 'center', padding: 14, fontSize: 16, minHeight: 50 }}>
              Continue to toss →
            </button>
          </>
        )}
      </div>
    </div>
  )
}
