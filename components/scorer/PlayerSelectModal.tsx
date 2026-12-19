'use client'
import { useId, type ReactNode } from 'react'
import { useDialogA11y } from '@/components/ui/useDialogA11y'
import type { MatchPlayer } from '@/lib/cricket/types'
import s from './sheet.module.css'

interface Props {
  purpose: 'new_batter' | 'change_bowler' | 'change_batter' | 'opener'
  players: MatchPlayer[]
  playerName: (id: string) => string
  previousBowlerId?: string   // grey out bowler who bowled previous over
  /** Players shown but not selectable, with the reason (e.g. bowled their maximum overs). */
  blocked?: Record<string, string>
  excludeIds?: string[]       // already out / on field
  /** The suggested pick: listed first and marked (ignored when that player cannot be picked). */
  preselectedId?: string | null
  /** The dialog's title (and accessible name); defaults per purpose. */
  title?: string
  subtitle?: string
  /** Per-player detail on the right of the row (e.g. a bowler's figures and overs left). */
  details?: Record<string, string>
  /** Extra actions under the list (the scorer's Undo, so a mistaken wicket/over can be undone here). */
  footer?: ReactNode
  /** False when the choice must be made (the next batter): no Cancel. */
  cancellable?: boolean
  onSelect: (matchPlayerId: string) => void
  onClose: () => void
}

const TITLE: Record<Props['purpose'], string> = {
  new_batter:    'Next batter',
  change_bowler: 'Next bowler',
  change_batter: 'Change batter',
  opener:        'Choose opener',
}
const SUGGESTED: Record<Props['purpose'], string> = { new_batter: 'Next in', change_bowler: 'Suggested', change_batter: 'Suggested', opener: 'Next in' }

/**
 * A bottom sheet to pick one player (redesign §6.4–6.5): the suggested pick first and marked, the rest alphabetical.
 * One tap picks; there is no confirm step (Undo covers a mistake). Blocked players are shown disabled with the reason.
 */
export default function PlayerSelectModal({
  purpose, players, playerName, previousBowlerId, blocked = {}, excludeIds = [], preselectedId = null, title, subtitle,
  details = {}, footer, cancellable = true, onSelect, onClose,
}: Props) {
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose)
  const uid = useId()
  const reasonFor = (id: string): string | undefined =>
    purpose === 'change_bowler' && id === previousBowlerId ? 'Bowled the last over' : blocked[id]
  const available = players
    .filter(p => !excludeIds.includes(p.id))
    .sort((a, b) => playerName(a.id).localeCompare(playerName(b.id), undefined, { sensitivity: 'base' }))
  const suggested = preselectedId && available.some(p => p.id === preselectedId) && !reasonFor(preselectedId) ? preselectedId : null
  const ordered = suggested ? [...available.filter(p => p.id === suggested), ...available.filter(p => p.id !== suggested)] : available
  const heading = title ?? TITLE[purpose]

  return (
    <div className={s.overlay} onClick={onClose}>
      <div className={s.sheet} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`} tabIndex={-1} onClick={e => e.stopPropagation()}>
        <div className={s.handle} />
        <div className={s.head}>
          <h2 id={`${uid}-t`} className={s.title}>{heading}</h2>
          {subtitle && <p className={s.subtitle}>{subtitle}</p>}
        </div>

        {available.length === 0 && <p className={s.empty}>No players available.</p>}

        <ul className={s.list}>
          {ordered.map(p => {
            const reason = reasonFor(p.id)
            const isSuggested = suggested === p.id
            const mark = [p.is_captain && 'Captain', p.is_keeper && 'Keeper'].filter(Boolean).join(' and ')
            const description = [isSuggested && SUGGESTED[purpose], mark, details[p.id], reason].filter(Boolean).join(' · ')
            const nameId = `${uid}-n-${p.id}`
            const descId = `${uid}-d-${p.id}`
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className={s.row}
                  data-id={p.id}
                  data-suggested={isSuggested || undefined}
                  disabled={!!reason}
                  aria-labelledby={nameId}
                  aria-describedby={description ? descId : undefined}
                  onClick={() => { if (!reason) { onSelect(p.id); onClose() } }}
                >
                  <span className={s.rowMain}>
                    <span className={s.rowName}>
                      <span id={nameId}>{playerName(p.id)}</span>
                      {(p.is_captain || p.is_keeper) && <span aria-hidden className={s.mark}>{p.is_captain ? '(c)' : ''}{p.is_keeper ? ' (wk)' : ''}</span>}
                    </span>
                    {reason && <span className={s.rowNote}>{reason}</span>}
                    <span id={descId} hidden>{description}</span>
                  </span>
                  <span className={s.rowSide} aria-hidden>
                    {details[p.id]}
                    {isSuggested && <span className={s.tag}>{SUGGESTED[purpose]}</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>

        {(footer || cancellable) && (
          <div className={s.footer}>
            {footer}
            {cancellable && <button type="button" className={s.quietBtn} onClick={onClose}>Cancel</button>}
          </div>
        )}
      </div>
    </div>
  )
}
