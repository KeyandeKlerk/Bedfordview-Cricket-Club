import DialogFrame from '@/components/ui/DialogFrame'
import { useId } from 'react'
import { READ_ONLY_HINT } from '@/lib/club-status'
import type { Player } from '@/lib/db/people'
import { BATTING_STYLES, BOWLING_STYLES } from '../_lib/players'
import type { PlayersState } from '../_lib/usePlayersAdmin'
import { useWords } from '@/components/layout/SessionProvider'

export function EditPlayerModal({ pa }: { pa: PlayersState }) {
  const w = useWords()
  const uid = useId()
  const { readOnly, editPlayer, form, setForm, saving, formError, closeModal, handleSave, isNew } = pa
  return (
      <div className="ap-modal-overlay" onClick={e => { if (e.target === e.currentTarget) closeModal() }}>
        <DialogFrame className="ap-modal" label={isNew ? `New ${w.person}` : `Edit ${w.person}`} onClose={closeModal}>
          <div className="ap-modal-handle" />
          <div className="ap-modal-head">
            <div className="ap-modal-title">{isNew ? `New ${w.Person}` : `Edit ${(editPlayer as Player).first_name}`}</div>
            <button className="ap-modal-close" onClick={closeModal} aria-label="Close">✕</button>
          </div>
          <div className="ap-modal-body">
            <div className="ap-form-row">
              <div className="ap-field">
                <label className="ap-label" htmlFor={`${uid}-1`}>First Name *</label>
                <input id={`${uid}-1`} className="ap-input" placeholder="e.g. James" value={form.first_name ?? ''} onChange={e => setForm(p => ({ ...p, first_name: e.target.value }))} autoFocus={isNew} />
              </div>
              <div className="ap-field">
                <label className="ap-label" htmlFor={`${uid}-2`}>Last Name *</label>
                <input id={`${uid}-2`} className="ap-input" placeholder="e.g. Anderson" value={form.last_name ?? ''} onChange={e => setForm(p => ({ ...p, last_name: e.target.value }))} />
              </div>
            </div>
            <div className="ap-field">
              <label className="ap-label" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" checked={!!form.is_junior} onChange={e => setForm(p => ({ ...p, is_junior: e.target.checked }))} /> Junior {w.person}
              </label>
            </div>
            {pa.canEditDob && !isNew && (
              <div className="ap-field">
                <label className="ap-label" htmlFor={`${uid}-5`}>Date of birth (sets the age group)</label>
                <input id={`${uid}-5`} type="date" className="ap-input" value={pa.dob} max={new Date().toISOString().slice(0, 10)} onChange={e => pa.setDob(e.target.value)} />
              </div>
            )}
            <div className="ap-form-row">
              <div className="ap-field">
                <label className="ap-label" htmlFor={`${uid}-3`}>Batting Style</label>
                <select id={`${uid}-3`} className="ap-select" value={form.batting_style ?? ''} onChange={e => setForm(p => ({ ...p, batting_style: e.target.value }))}>
                  <option value="">Not set</option>
                  {BATTING_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="ap-field">
                <label className="ap-label" htmlFor={`${uid}-4`}>Bowling Style</label>
                <select id={`${uid}-4`} className="ap-select" value={form.bowling_style ?? ''} onChange={e => setForm(p => ({ ...p, bowling_style: e.target.value }))}>
                  <option value="">Not set</option>
                  {BOWLING_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
            {formError && <div className="ap-form-error">{formError}</div>}
            <div className="ap-form-actions">
              <button className="ap-btn-cancel" onClick={closeModal}>Cancel</button>
              <button className="ap-btn-save" onClick={handleSave} disabled={saving || readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>
                {saving ? 'Saving…' : isNew ? `Add ${w.Person}` : 'Save Changes'}
              </button>
            </div>
          </div>
        </DialogFrame>
      </div>
  )
}
