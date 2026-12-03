import DialogFrame from '@/components/ui/DialogFrame'
import type { SelectState } from '../_lib/useSelectXI'

export function OverrideModal({ s }: { s: SelectState }) {
  const { readOnly, roTitle, overrideTarget, setOverrideTarget, overrideReason, setOverrideReason, overrideError, setOverrideError, confirmOverride } = s
  if (!overrideTarget) return null
  return (
      <div
        className="sx-modal-overlay"
        onClick={e => { if (e.target === e.currentTarget) setOverrideTarget(null) }}
      >
        <DialogFrame className="sx-modal" label="Override unavailable player" onClose={() => setOverrideTarget(null)}>
          <div className="sx-modal-title">Player is unavailable</div>
          <div className="sx-modal-body">
            <strong style={{ color: 'var(--text)' }}>
              {overrideTarget.first_name} {overrideTarget.last_name}
            </strong>{' '}
            has marked themselves as unavailable
            {overrideTarget.avail_note && (
              <span style={{ fontStyle: 'italic' }}> — &ldquo;{overrideTarget.avail_note}&rdquo;</span>
            )}.
          </div>
          <div className="sx-modal-warning">
            <span>⚠</span>
            <span>You are overriding their availability response. Please provide a reason.</span>
          </div>
          <div className="sx-modal-field">
            <label htmlFor="override-reason">Reason for override</label>
            <input
              id="override-reason"
              className="input"
              value={overrideReason}
              onChange={e => { setOverrideReason(e.target.value); setOverrideError('') }}
              placeholder="e.g. Player contacted coach directly"
              autoFocus
            />
            {overrideError && <div className="sx-modal-err">{overrideError}</div>}
          </div>
          <div className="sx-modal-actions">
            <button className="sx-modal-cancel" onClick={() => setOverrideTarget(null)}>
              Cancel
            </button>
            <button className="sx-modal-override" onClick={confirmOverride} disabled={readOnly} title={roTitle}>
              Override & Select
            </button>
          </div>
        </DialogFrame>
      </div>
  )
}
