'use client'
import { useId, useState, type ReactNode } from 'react'
import { useDialogA11y } from '@/components/ui/useDialogA11y'
import type { MatchPlayer } from '@/lib/cricket/types'

interface Props {
  purpose: 'new_batter' | 'change_bowler' | 'change_batter' | 'opener'
  players: MatchPlayer[]
  playerName: (id: string) => string
  previousBowlerId?: string   // grey out bowler who bowled previous over
  /** Players shown but not selectable, with the reason (e.g. bowled their maximum overs). */
  blocked?: Record<string, string>
  excludeIds?: string[]       // already out / on field
  /** The suggested pick: listed first and already chosen (ignored when that player cannot be picked). */
  preselectedId?: string | null
  /** The confirm button's text for the chosen player, e.g. "Send in Ann Lee". */
  confirmLabel: (name: string) => string
  subtitle?: string
  /** Per-player detail under the name (e.g. a bowler's figures and overs left). */
  details?: Record<string, string>
  /** Extra actions under the list (the scorer's "Undo last ball", so a mistaken wicket/over can be undone here). */
  footer?: ReactNode
  onSelect: (matchPlayerId: string) => void
  onClose: () => void
}

const TITLE: Record<Props['purpose'], string> = {
  new_batter:    'Select Next Batter',
  change_bowler: 'Select Bowler',
  change_batter: 'Change Batter',
  opener:        'Choose Opener',
}

/**
 * A bottom sheet to pick one player: the suggested pick first and chosen, the rest alphabetical; tapping a row
 * chooses it and the confirm button (naming the player) records the choice, so a stray tap never commits.
 */
export default function PlayerSelectModal({
  purpose,
  players,
  playerName,
  previousBowlerId,
  blocked = {},
  excludeIds = [],
  preselectedId = null,
  confirmLabel,
  subtitle,
  details = {},
  footer,
  onSelect,
  onClose,
}: Props) {
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose)
  const uid = useId()
  const reasonFor = (id: string): string | undefined =>
    purpose === 'change_bowler' && id === previousBowlerId ? 'Can’t bowl consecutive overs' : blocked[id]
  const available = players
    .filter(p => !excludeIds.includes(p.id))
    .sort((a, b) => playerName(a.id).localeCompare(playerName(b.id), undefined, { sensitivity: 'base' }))
  const suggested = preselectedId && available.some(p => p.id === preselectedId) && !reasonFor(preselectedId) ? preselectedId : null
  const ordered = suggested ? [...available.filter(p => p.id === suggested), ...available.filter(p => p.id !== suggested)] : available
  const [chosen, setChosen] = useState<string | null>(suggested)
  const pick = chosen && available.some(p => p.id === chosen) && !reasonFor(chosen) ? chosen : null

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center', zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--panel)', border: '1px solid var(--border)',
          borderTopLeftRadius: 16, borderTopRightRadius: 16,
          borderBottomLeftRadius: 0, borderBottomRightRadius: 0,
          padding: '16px 20px 8px',
          width: '100%', maxWidth: 480,
          maxHeight: '85dvh',
          display: 'flex', flexDirection: 'column',
        }}
        ref={dialogRef} role="dialog" aria-modal="true" aria-label={TITLE[purpose]} tabIndex={-1} onClick={e => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div style={{ width: 40, height: 4, borderRadius: 2, background: 'var(--border)', margin: '0 auto 12px' }} />

        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 900, textTransform: 'uppercase', marginBottom: subtitle ? 2 : 12 }}>
          {TITLE[purpose]}
        </h3>
        {subtitle && <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 12 }}>{subtitle}</p>}

        {available.length === 0 && (
          <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 16 }}>No players available.</p>
        )}

        <ul style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto', padding: '0 0 8px', margin: 0, listStyle: 'none' }}>
          {ordered.map(p => {
            const reason = reasonFor(p.id)
            const isChosen = pick === p.id
            const mark = [p.is_captain && 'Captain', p.is_keeper && 'Keeper'].filter(Boolean).join(' and ')
            const description = [mark, details[p.id], reason].filter(Boolean).join(' · ')
            const nameId = `${uid}-n-${p.id}`
            const descId = `${uid}-d-${p.id}`
            return (
              <li key={p.id}>
                <button
                  type="button"
                  data-id={p.id}
                  onClick={() => { if (!reason) setChosen(p.id) }}
                  disabled={!!reason}
                  aria-pressed={isChosen}
                  aria-labelledby={nameId}
                  aria-describedby={description ? descId : undefined}
                  className="btn btn-ghost"
                  style={{
                    width: '100%', justifyContent: 'space-between', fontSize: 15, padding: '10px 14px', minHeight: 50,
                    opacity: reason ? 0.45 : 1, alignItems: 'center', gap: 10, textAlign: 'left',
                    borderColor: isChosen ? 'var(--sky)' : undefined,
                    background: isChosen ? 'rgb(var(--c-sky) / 0.10)' : undefined,
                  }}
                >
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                    <span style={{ fontWeight: 700 }}>
                      {(p.is_captain || p.is_keeper) && (
                        <span aria-hidden style={{ color: 'var(--gold)', marginRight: 6 }}>{p.is_captain ? '(C)' : ''}{p.is_keeper ? '†' : ''}</span>
                      )}
                      <span id={nameId}>{playerName(p.id)}</span>
                    </span>
                    {(details[p.id] || reason) && (
                      <span style={{ fontSize: 12, color: 'var(--dim)', fontWeight: 400, fontStyle: reason ? 'italic' : 'normal' }}>
                        {[details[p.id], reason].filter(Boolean).join(' · ')}
                      </span>
                    )}
                    <span id={descId} hidden>{description}</span>
                  </span>
                  {isChosen && <span aria-hidden style={{ color: 'var(--sky)', fontWeight: 900 }}>✓</span>}
                </button>
              </li>
            )
          })}
        </ul>

        <button
          type="button"
          className="btn btn-primary"
          disabled={!pick}
          onClick={() => { if (pick) { onSelect(pick); onClose() } }}
          style={{ width: '100%', justifyContent: 'center', minHeight: 52, marginTop: 8, fontSize: 16 }}
        >
          {pick ? confirmLabel(playerName(pick)) : 'Choose a player'}
        </button>

        {footer && <div style={{ marginTop: 8 }}>{footer}</div>}

        <button className="btn btn-ghost" onClick={onClose} style={{ width: '100%', justifyContent: 'center', marginTop: 8, marginBottom: 12, minHeight: 50 }}>
          Cancel
        </button>
      </div>
    </div>
  )
}
