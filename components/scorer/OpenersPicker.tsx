'use client'
import { useState } from 'react'
import PlayerSelectModal from './PlayerSelectModal'
import type { MatchPlayer } from '@/lib/cricket/types'
import st from './setup.module.css'

export interface Openers { striker: string | null; nonStriker: string | null; bowler: string | null }

/**
 * The openers to show: a chosen one stays (when still in `batters`); an empty slot takes the first batter in the
 * batting order who is not in the other slot. So batting positions 1 and 2 open unless the scorer changes them.
 */
export function resolveOpeners(batters: MatchPlayer[], striker: string | null, nonStriker: string | null): [string | null, string | null] {
  const has = (id: string | null) => !!id && batters.some(p => p.id === id)
  const order = batters.filter(p => p.batting_position != null).sort((a, b) => a.batting_position! - b.batting_position!)
  const s0 = has(striker) ? striker : null
  const n0 = has(nonStriker) && nonStriker !== s0 ? nonStriker : null
  const s = s0 ?? order.find(p => p.id !== n0)?.id ?? null
  const n = n0 ?? order.find(p => p.id !== s)?.id ?? null
  return [s, n]
}

interface Props extends Openers {
  batters: MatchPlayer[]
  bowlers: MatchPlayer[]
  playerName: (id: string) => string
  onChange: (next: Openers) => void
}

type Slot = 'striker' | 'nonStriker'
const LABEL: Record<Slot, string> = { striker: 'On strike', nonStriker: 'Non-striker' }
/** Bowlers shown before "Show all". */
const FIRST_BOWLERS = 6

/**
 * "Who's opening?" (redesign §6.1, screen B): the striker and non-striker from batting positions 1 and 2, each with
 * Change (the pick sheet, one tap), "Swap who's on strike", then the opening bowler: one tap in a two-column grid
 * (alphabetical; "Show all" past six). No confirm step anywhere.
 */
export default function OpenersPicker({ batters, bowlers, playerName, striker, nonStriker, bowler, onChange }: Props) {
  const [open, setOpen] = useState<Slot | null>(null)
  const [all, setAll] = useState(false)
  const value: Openers = { striker, nonStriker, bowler }
  const set = (slot: Slot | 'bowler', id: string | null) => onChange({ ...value, [slot]: id })
  const sorted = [...bowlers].sort((a, b) => playerName(a.id).localeCompare(playerName(b.id), undefined, { sensitivity: 'base' }))
  // The chosen bowler always shows, even past the first six.
  const shown = all || sorted.length <= FIRST_BOWLERS ? sorted
    : [...sorted.slice(0, FIRST_BOWLERS), ...sorted.slice(FIRST_BOWLERS).filter(p => p.id === bowler)]

  return (
    <>
      <div className={st.openers}>
        {(['striker', 'nonStriker'] as const).map(slot => {
          const id = value[slot]
          return (
            <div key={slot} className={st.opener}>
              <div className={st.checkBody}>
                <span className={st.openerLabel}>{LABEL[slot]}</span>
                <span className={st.openerName}>{id ? playerName(id) : 'Choose…'}</span>
              </div>
              {/* the accessible name reads "On strike Ann Lee" */}
              <button type="button" className={st.change} aria-label={`${LABEL[slot]} ${id ? playerName(id) : 'Choose…'}`} onClick={() => setOpen(slot)}>Change</button>
            </div>
          )
        })}
      </div>
      <button type="button" className={st.swap} disabled={!striker || !nonStriker}
        onClick={() => onChange({ ...value, striker: nonStriker, nonStriker: striker })}>
        ⇅ Swap who&apos;s on strike
      </button>

      <section className={st.section} aria-labelledby="opening-bowler">
        <h2 className={st.h2} id="opening-bowler">Opening bowler · tap one</h2>
        <div className={st.bowlers} role="group" aria-labelledby="opening-bowler">
          {shown.map(p => (
            <button key={p.id} type="button" className={st.bowler} aria-pressed={bowler === p.id} onClick={() => set('bowler', p.id)}>
              {playerName(p.id)}
            </button>
          ))}
        </div>
        {!all && sorted.length > FIRST_BOWLERS && (
          <button type="button" className={st.showAll} onClick={() => setAll(true)}>Show all {sorted.length}</button>
        )}
      </section>

      {open && (
        <PlayerSelectModal
          purpose="opener"
          players={batters}
          playerName={playerName}
          excludeIds={[open === 'striker' ? nonStriker : striker].filter((x): x is string => !!x)}
          preselectedId={value[open]}
          subtitle={LABEL[open]}
          onSelect={id => set(open, id)}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}
