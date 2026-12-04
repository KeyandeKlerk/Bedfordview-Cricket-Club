'use client'
import { useState } from 'react'
import PlayerSelectModal from './PlayerSelectModal'
import type { MatchPlayer } from '@/lib/cricket/types'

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

type Slot = 'striker' | 'nonStriker' | 'bowler'
const LABEL: Record<Slot, string> = { striker: 'On strike', nonStriker: 'Non-striker', bowler: 'Opening bowler' }

/** On strike, Non-striker and Opening bowler rows; each opens the pick sheet (current pick first, the rest alphabetical). */
export default function OpenersPicker({ batters, bowlers, playerName, striker, nonStriker, bowler, onChange }: Props) {
  const [open, setOpen] = useState<Slot | null>(null)
  const value: Openers = { striker, nonStriker, bowler }
  const set = (slot: Slot, id: string) => onChange({ ...value, [slot]: id })

  return (
    <>
      {(['striker', 'nonStriker', 'bowler'] as const).map(slot => {
        const id = value[slot]
        return (
          <button key={slot} type="button" className={id ? 'btn btn-outline' : 'btn btn-ghost'} onClick={() => setOpen(slot)}
            style={{ width: '100%', minHeight: 50, marginBottom: 10, justifyContent: 'space-between', gap: 12, fontSize: 15, textAlign: 'left' }}>
            <span style={{ fontSize: 12, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.05em', flexShrink: 0 }}>{LABEL[slot]}</span>
            {' '}{/* the accessible name reads "On strike Ann Lee" */}
            <span style={{ fontWeight: 700, color: id ? 'var(--text)' : 'var(--dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
              {id ? playerName(id) : 'Choose…'}
            </span>
          </button>
        )
      })}
      {(open === 'striker' || open === 'nonStriker') && (
        <PlayerSelectModal
          purpose="opener"
          players={batters}
          playerName={playerName}
          excludeIds={[open === 'striker' ? nonStriker : striker].filter((x): x is string => !!x)}
          preselectedId={value[open]}
          subtitle={LABEL[open]}
          confirmLabel={name => open === 'striker' ? `${name} on strike` : `${name} at the other end`}
          onSelect={id => set(open, id)}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'bowler' && (
        <PlayerSelectModal
          purpose="change_bowler"
          players={bowlers}
          playerName={playerName}
          preselectedId={bowler}
          confirmLabel={name => `${name} to bowl`}
          onSelect={id => set('bowler', id)}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}
