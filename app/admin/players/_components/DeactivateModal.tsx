import DialogFrame from '@/components/ui/DialogFrame'
import { READ_ONLY_HINT } from '@/lib/club-status'

import type { PlayersState } from '../_lib/usePlayersAdmin'
import { useWords } from '@/components/layout/SessionProvider'

export function DeactivateModal({ pa }: { pa: PlayersState }) {
  const w = useWords()
  const { readOnly, deactivateTarget, setDeactivateTarget, deactivating, confirmDeactivate } = pa
  if (!deactivateTarget) return null
  return (
      <div className="ap-conf-overlay" onClick={e => { if (e.target === e.currentTarget) setDeactivateTarget(null) }}>
        <DialogFrame className="ap-conf-modal warn" label={`Deactivate ${w.person}`} onClose={() => setDeactivateTarget(null)}>
          <div className="ap-conf-title">Deactivate {w.person}?</div>
          <div className="ap-conf-body">
            <strong style={{ color: 'var(--text)' }}>{deactivateTarget.first_name} {deactivateTarget.last_name}</strong>{' '}
            will be marked as inactive and will no longer appear in match selections. You can reactivate them via Edit at any time.
          </div>
          <div className="ap-conf-actions">
            <button className="ap-conf-cancel" onClick={() => setDeactivateTarget(null)}>Cancel</button>
            <button className="ap-conf-btn-warn" onClick={confirmDeactivate} disabled={deactivating || readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>
              {deactivating ? 'Deactivating…' : 'Deactivate'}
            </button>
          </div>
        </DialogFrame>
      </div>
  )
}
