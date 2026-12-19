'use client'
import { useId, useState } from 'react'
import DialogFrame from '@/components/ui/DialogFrame'
import { useClub } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { createBrowserDb } from '@/lib/supabase/browser'
import { getMatch, recordMatchResult, type MatchResultInput, type MatchWithRefs } from '@/lib/db/cricket'
import { isDbError, toDbError } from '@/lib/db/errors'

type Kind = MatchResultInput['result_type']
type Unit = 'runs' | 'wickets'

/** A match gets its result by hand when it has started and was never scored here (a scored one has a toss). */
export function canEnterResult(m: Pick<MatchWithRefs, 'status' | 'match_date' | 'toss_decision'>, now = Date.now()): boolean {
  return (m.status === 'upcoming' || m.status === 'completed' || m.status === 'abandoned')
    && !m.toss_decision && new Date(m.match_date).getTime() <= now
}

const FIELD: React.CSSProperties = {
  width: '100%', minHeight: 44, padding: '8px 12px', borderRadius: 8, fontSize: 16,
  background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)',
}

export default function ResultForm({ match, readOnly, onClose, onSaved }: {
  match: MatchWithRefs
  readOnly: boolean
  onClose: () => void
  onSaved: (m: MatchWithRefs) => void
}) {
  const id = useId()
  const club = useClub()
  const opponent = match.opponent?.canonical_name ?? 'Opposition'
  const [kind, setKind] = useState<Kind | ''>(match.result_type ?? '')
  const [margin, setMargin] = useState(String(match.margin_runs ?? match.margin_wickets ?? ''))
  const [unit, setUnit] = useState<Unit>(match.margin_wickets != null ? 'wickets' : 'runs')
  const [ours, setOurs] = useState(match.our_score ?? '')
  const [theirs, setTheirs] = useState(match.their_score ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const decided = kind === 'win' || kind === 'loss'

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!kind) return setError('Choose the result.')
    const n = Number(margin)
    const max = unit === 'runs' ? 2000 : 15
    if (decided && margin.trim() && !(Number.isInteger(n) && n >= 1 && n <= max)) {
      return setError(`The margin must be a whole number from 1 to ${max}, or leave it empty.`)
    }
    setSaving(true)
    setError(null)
    const db = createBrowserDb()
    try {
      await recordMatchResult(db, match.id, {
        result_type: kind,
        ...(decided && margin.trim() ? (unit === 'runs' ? { margin_runs: n } : { margin_wickets: n }) : {}),
        our_score: ours.trim(),
        their_score: theirs.trim(),
      })
      onSaved(await getMatch(db, match.id))
    } catch (err) {
      setError(isDbError(err, 'INVALID_TRANSITION')
        ? 'This match was scored here, so its result comes from the scorecard.'
        : isDbError(err, 'LOCK_HELD') ? 'Someone has this match open for scoring. Ask them to close it first.' : toDbError(err).message)
      setSaving(false)
    }
  }

  return (
    <div className="am-modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <DialogFrame className="am-modal" label={`Result against ${opponent}`} onClose={onClose} style={{ maxHeight: '90dvh', overflowY: 'auto', textAlign: 'left' }}>
        <div className="am-modal-title">Result against {opponent}</div>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 16px' }}>
          For a match that was not scored here. It shows with your results but adds nothing to player statistics.
        </p>
        <form onSubmit={save} style={{ display: 'grid', gap: 14 }}>
          <div>
            <label htmlFor={`${id}-kind`}>Result</label>
            <select id={`${id}-kind`} style={FIELD} value={kind} onChange={e => setKind(e.target.value as Kind)}>
              <option value="" disabled>Choose the result</option>
              <option value="win">{club.shortName} won</option>
              <option value="loss">{opponent} won</option>
              <option value="tie">Tie</option>
              <option value="draw">Draw</option>
              <option value="no_result">No result</option>
              <option value="abandoned">Abandoned</option>
            </select>
          </div>
          {decided && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label htmlFor={`${id}-margin`}>Won by (optional)</label>
                <input id={`${id}-margin`} style={FIELD} inputMode="numeric" value={margin} onChange={e => setMargin(e.target.value)} />
              </div>
              <div>
                <label htmlFor={`${id}-unit`}>Runs or wickets</label>
                <select id={`${id}-unit`} style={FIELD} value={unit} onChange={e => setUnit(e.target.value as Unit)}>
                  <option value="runs">Runs</option>
                  <option value="wickets">Wickets</option>
                </select>
              </div>
            </div>
          )}
          <div>
            <label htmlFor={`${id}-ours`}>{club.shortName} score (optional)</label>
            <input id={`${id}-ours`} style={FIELD} maxLength={30} placeholder="150/6 (20)" value={ours} onChange={e => setOurs(e.target.value)} />
          </div>
          <div>
            <label htmlFor={`${id}-theirs`}>{opponent} score (optional)</label>
            <input id={`${id}-theirs`} style={FIELD} maxLength={30} placeholder="149 (19.4)" value={theirs} onChange={e => setTheirs(e.target.value)} />
          </div>
          {error && <p role="alert" style={{ color: 'rgb(var(--c-red-soft))', fontSize: 14, margin: 0 }}>{error}</p>}
          <div className="am-modal-actions">
            <button type="button" className="am-modal-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving || readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>{saving ? 'Saving…' : 'Save result'}</button>
          </div>
        </form>
      </DialogFrame>
    </div>
  )
}
