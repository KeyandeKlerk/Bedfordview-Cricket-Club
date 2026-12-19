'use client'
import { useCallback, useState, type ReactNode } from 'react'
import type { MatchPlayer } from '@/lib/cricket/types'
import type { OppositionPlayerOption } from '@/lib/db/cricket'
import SetupBccXi from './SetupBccXi'
import SetupOppXi, { oppDraftsValid, type OppositionPick } from './SetupOppXi'
import { byFirstName, pickKey, type Mark } from './pickKey'
import st from './setup.module.css'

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
  /** "LDCC v Reiger Park" and "Main Oval · League" under "Ready to score?". */
  title?: string
  meta?: string
  /** More check rows after the two XIs (the rules row). */
  extraChecks?: ReactNode
  /** The toss, under the checks. */
  toss?: ReactNode
  /** What is still missing outside the XIs (e.g. "the toss"); the primary waits for it. */
  notReady?: string | null
  /** Both XIs with captain/keeper flags (sent later by start_match / amend_match_setup). */
  onComplete: (players: MatchPlayer[], shortSides: Record<Side, boolean>) => void
}

const label: React.CSSProperties = { fontSize: 14, color: 'var(--muted)', marginBottom: 4 }
const selectStyle = (on: boolean): React.CSSProperties => ({
  width: '100%', minHeight: 44, padding: '10px 10px', background: 'var(--surface)', borderRadius: 8, fontSize: 15,
  border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`, color: on ? 'var(--text)' : 'var(--dim)',
})

/**
 * "Ready to score?" (redesign §6.1): a check row per side (✓ when complete, Change opens that side's XI picker as a
 * full-screen sheet), then the rules row and the toss from the scorer. Both lists stay mounted while their sheet is
 * closed, so nothing is lost. "Next: openers" needs both sides complete and nothing else missing.
 */
export default function TeamSetup({
  matchId, ourSide, ourName, oppName, xiSize, availablePlayers, initialOurIds, oppositionList, initialOppPicks,
  initialShortSides, initialFlags, readOnly = false, readOnlyReason, title, meta, extraChecks, toss, notReady = null, onComplete,
}: Props) {
  const oppSide: Side = ourSide === 'home' ? 'away' : 'home'
  const [open, setOpen] = useState<Side | null>(null)
  const fromSelection = initialOurIds.length === 0 && availablePlayers.some(p => p._preselected)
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
  const missingLine = [
    ...order.filter(s => !complete(s)).map(s => `${sideName(s)}: ${missing(s).join(', ')}`),
    ...(notReady ? [notReady] : []),
  ].join(' · ')
  const nameByKey = (side: Side, key: string | undefined) => { const d = key ? sides[side].drafts.find(x => pickKey(x) === key) : undefined; return d ? nameOf(d) : null }
  function detail(side: Side): string {
    const n = xiOf(side).length
    if (n === 0) return 'Pick the XI'
    if (!complete(side)) return missing(side).join(', ')
    const parts = [
      side === ourSide && fromSelection ? 'From Select XI' : null,
      nameByKey(side, captain[side]) && `${nameByKey(side, captain[side])} (c)`,
      nameByKey(side, keeper[side]) && `${nameByKey(side, keeper[side])} (wk)`,
      twelfth[side] && nameByKey(side, twelfth[side]) ? `12th man ${nameByKey(side, twelfth[side])}` : null,
    ]
    return parts.filter(Boolean).join(' · ')
  }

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

  const sheet = (side: Side, body: ReactNode) => (
    <div className={st.sheet} role="dialog" aria-modal="true" aria-label={`${sideName(side)} XI`} hidden={open !== side}
      onKeyDown={e => { if (e.key === 'Escape') setOpen(null) }}>
      <div className={st.sheetHead}>
        <h2 className={st.sheetTitle}>{sideName(side)} XI</h2>
      </div>
      <div className={st.sheetBody}>
        {/* Read-only keeps the lists mounted (nothing typed or ticked is lost if the lock comes back), just disabled. */}
        <fieldset disabled={readOnly} style={{ padding: 0, margin: 0, border: 'none', minWidth: 0 }}>
          {pickers(side)}
          {body}
        </fieldset>
      </div>
      <div className={st.sheetFoot}>
        {!readOnly && missing(side).length > 0 && <p className={st.missing}>Still to do: {missing(side).join(', ')}</p>}
        <button type="button" className={st.primary} onClick={() => setOpen(null)}>
          Done · {xiOf(side).length} player{xiOf(side).length === 1 ? '' : 's'}
        </button>
      </div>
    </div>
  )

  return (
    <div className={st.screen}>
      <h1 className={st.h1}>Ready to score?</h1>
      {title && <p className={st.matchTitle}>{title}</p>}
      {meta && <p className={st.meta}>{meta}</p>}

      <ul className={st.checks} aria-label="Before the first ball">
        {order.map(side => {
          const n = xiOf(side).length
          const ok = complete(side)
          return (
            <li key={side} className={st.check} data-testid={`xi-row-${side === ourSide ? 'ours' : 'opp'}`}>
              <span className={`${st.tick} ${ok ? st.done : ''}`} aria-hidden>✓</span>
              <div className={st.checkBody}>
                {/* Only the name shortens; the count is its own element. */}
                <span className={st.checkTitle}>
                  <span>{sideName(side)} XI</span> · <span>{n} player{n === 1 ? '' : 's'}</span>
                </span>
                <span className={st.checkDetail}>{detail(side)}</span>
              </div>
              <button type="button" className={st.change} aria-label={`${n === 0 ? 'Pick' : side === ourSide ? 'Change' : 'Review'} ${sideName(side)} XI`}
                onClick={() => setOpen(side)}>
                {n === 0 ? 'Pick' : side === ourSide ? 'Change' : 'Review'}
              </button>
            </li>
          )
        })}
        {extraChecks}
      </ul>

      {toss}

      <div className={st.footer}>
        {readOnly ? (
          <p className={st.missing} style={{ textAlign: 'center', margin: 0 }}>{readOnlyReason ?? 'Read-only.'}</p>
        ) : (
          <>
            {missingLine && <p className={st.missing}>{missingLine}</p>}
            <button type="button" className={st.primary} disabled={!!missingLine} onClick={handleContinue}>Next: openers</button>
          </>
        )}
      </div>

      {sheet(ourSide, (
        <SetupBccXi matchId={matchId} ourSide={ourSide} xiSize={xiSize} availablePlayers={availablePlayers}
          initialPlayerIds={initialOurIds} initialShortSide={initialShortSides[ourSide]}
          marks={marksFor(ourSide)} onChange={reportOurs} />
      ))}
      {sheet(oppSide, (
        <SetupOppXi matchId={matchId} oppSide={oppSide} xiSize={xiSize} list={oppositionList}
          initialPicks={initialOppPicks} initialShortSide={initialShortSides[oppSide]}
          marks={marksFor(oppSide)} onChange={reportOpp} />
      ))}
    </div>
  )
}
