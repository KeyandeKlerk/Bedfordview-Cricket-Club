'use client'
import { matchLabel } from '@/lib/cricket/match-label'
import { useState } from 'react'
import { READ_ONLY_HINT } from '@/lib/club-status'
import type { PlayerAvailability, WindowMatch } from '@/lib/db/availability'

type Status = 'available' | 'unavailable' | 'tentative'

const OPTIONS: { status: Status; label: string; mark: string }[] = [
  { status: 'available', label: 'Available', mark: '✅' },
  { status: 'tentative', label: 'Tentative', mark: '❓' },
  { status: 'unavailable', label: 'Unavailable', mark: '❌' },
]

function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' })
}

/** One question ("are you free for this?") with three answers and an optional note. `matchId` null = all matches. */
function AnswerCard({ title, meta, hint, current, note: savedNote, disabled, readOnly, busyStatus, onAnswer }: {
  title: string
  meta?: string
  hint?: string
  current: Status | null
  note: string | null
  disabled: boolean
  readOnly: boolean
  busyStatus: Status | null
  onAnswer: (status: Status, note: string) => void
}) {
  const [note, setNote] = useState(savedNote ?? '')
  const noteChanged = current !== null && note.trim() !== (savedNote ?? '')
  return (
    <div className="ma-card" role="group" aria-label={title}>
      <div className="ma-card-head">
        <div className="ma-card-title">{title}</div>
        {meta && <div className="ma-card-meta">{meta}</div>}
      </div>
      <div className="ma-options">
        {OPTIONS.map(o => (
          <button
            key={o.status}
            type="button"
            className={`ma-option ma-${o.status}${current === o.status ? ' active' : ''}`}
            aria-pressed={current === o.status}
            disabled={disabled || readOnly || busyStatus !== null}
            title={readOnly ? READ_ONLY_HINT : undefined}
            onClick={() => onAnswer(o.status, note)}
          >
            <span aria-hidden="true">{busyStatus === o.status ? '…' : o.mark}</span> {o.label}
          </button>
        ))}
      </div>
      {hint && <div className="ma-hint">{hint}</div>}
      {!disabled && (
        <div className="ma-note">
          <input
            className="ma-note-input"
            type="text"
            maxLength={500}
            aria-label={`Note for ${title}`}
            placeholder="Note (optional)"
            value={note}
            onChange={e => setNote(e.target.value)}
          />
          {noteChanged && current && (
            <button type="button" className="btn btn-ghost ma-note-save" disabled={readOnly || busyStatus !== null}
              title={readOnly ? READ_ONLY_HINT : undefined} onClick={() => onAnswer(current, note)}>
              Save note
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * A window with two or more fixtures: answer each one (a weekend with a Saturday and a Sunday match gets separate
 * answers), or all of them at once. A match without its own answer shows the all-matches answer.
 */
export function MatchAnswerCards({ matches, offerAll = true, shortName, rows, disabled, readOnly, busy, onAnswer }: {
  matches: WindowMatch[]
  /** False when the window has matches this player is not asked about. */
  offerAll?: boolean
  shortName: string
  rows: PlayerAvailability[]
  disabled: boolean
  readOnly: boolean
  busy: { matchId: string | null; status: Status } | null
  onAnswer: (matchId: string | null, status: Status, note: string) => void
}) {
  const whole = rows.find(r => r.match_id == null)
  const answeredCount = matches.filter(m => rows.some(r => r.match_id === m.id) || whole).length
  const busyFor = (id: string | null) => (busy && busy.matchId === id ? busy.status : null)
  return (
    <div className="ma-wrap">
      <div className="ma-progress" role="status">{answeredCount} of {matches.length} matches answered</div>
      {offerAll && <AnswerCard
        key={`all:${whole?.status ?? ''}:${whole?.note ?? ''}`}
        title="All matches"
        hint="One answer for every match below. You can still change a single match afterwards."
        current={whole ? (whole.status as Status) : null}
        note={whole?.note ?? null}
        disabled={disabled}
        readOnly={readOnly}
        busyStatus={busyFor(null)}
        onAnswer={(s, n) => onAnswer(null, s, n)}
      />}
      {matches.map(m => {
        const own = rows.find(r => r.match_id === m.id)
        const shown = own ?? whole
        return (
          <AnswerCard
            key={`${m.id}:${own?.status ?? ''}:${own?.note ?? ''}`}
            title={`${formatDate(m.match_date)} vs ${m.opponent?.canonical_name ?? 'Unknown'}`}
            meta={[shortName, matchLabel(m)].filter(Boolean).join(' · ')}
            hint={!own && whole ? 'Using your all-matches answer' : undefined}
            current={shown ? (shown.status as Status) : null}
            note={own?.note ?? null}
            disabled={disabled}
            readOnly={readOnly}
            busyStatus={busyFor(m.id)}
            onAnswer={(s, n) => onAnswer(m.id, s, n)}
          />
        )
      })}
    </div>
  )
}
