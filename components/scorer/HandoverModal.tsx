'use client'
import { useDialogA11y } from '@/components/ui/useDialogA11y'
import { useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { toDbError } from '@/lib/db/errors'
import { listScorers, requestHandover } from '@/lib/db/scoring'

interface ScorerUser {
  user_id: string
  display: string
}

interface Props {
  matchId: string
  currentUserId: string
  onInitiated: (recipientId: string, recipientDisplay: string) => void
  /** request_handover refused because this device no longer holds the lock. */
  onLockLost?: () => void
  onClose: () => void
}

/**
 * The lock holder offers scoring to another scorer (request_handover); they take it over from their device
 * with "Accept handover" (accept_handover) within 5 minutes. Candidates come from list_scorers (scorer/admin users).
 */
export default function HandoverModal({ matchId, currentUserId, onInitiated, onLockLost, onClose }: Props) {
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose)
  const [scorers, setScorers]     = useState<ScorerUser[]>([])
  const [selected, setSelected]   = useState<string | null>(null)
  const [loading, setLoading]     = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError]         = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    listScorers(createBrowserDb())
      .then((rows) => {
        if (cancelled) return
        const others = rows.filter((r) => r.user_id !== currentUserId)
        // Unlinked users are all called "Scorer": tell same-named entries apart by an id prefix.
        const dup = (name: string) => others.filter((o) => o.display_name === name).length > 1
        setScorers(others.map((r) => ({ user_id: r.user_id, display: dup(r.display_name) ? `${r.display_name} (${r.user_id.slice(0, 4)})` : r.display_name })))
      })
      .catch((e) => { if (!cancelled) setError(toDbError(e).message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [currentUserId])

  async function handleConfirm() {
    if (!selected) return
    setSubmitting(true)
    setError(null)
    try {
      await requestHandover(createBrowserDb(), matchId, selected)
    } catch (raw) {
      const e = toDbError(raw)
      if (e.code === 'NOT_LOCK_HOLDER') onLockLost?.()
      setError(e.message)
      setSubmitting(false)
      return
    }
    const recipient = scorers.find(s => s.user_id === selected)
    onInitiated(selected, recipient?.display ?? 'them')
  }

  return (
    <div
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(0,0,0,0.7)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 200, padding: '20px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'rgb(var(--c-surface))',
          border: '1px solid rgb(var(--c-blue-mid) / 0.25)',
          borderRadius: 14,
          padding: '28px 24px',
          width: '100%',
          maxWidth: 400,
          maxHeight: '100%', overflowY: 'auto',
        }}
        ref={dialogRef} role="dialog" aria-modal="true" aria-label="Hand over scoring" tabIndex={-1} onClick={e => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <div style={{ minWidth: 0, fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 18, color: 'var(--text)' }}>
            Hand Over Scoring
          </div>
          <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 20, cursor: 'pointer', lineHeight: 1, minWidth: 44, minHeight: 44, flexShrink: 0 }}>×</button>
        </div>

        <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 20, lineHeight: 1.6 }}>
          Select a scorer to hand control to. Within 5 minutes they tap &quot;Accept handover&quot; on their device to take over.
        </p>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '20px 0', color: 'var(--muted)', fontSize: 13 }}>Loading scorers…</div>
        ) : scorers.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '20px 0', color: 'rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)))', fontSize: 13 }}>
            No other scorers available.
          </div>
        ) : (
          <div style={{ marginBottom: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {scorers.map(s => (
              <button
                key={s.user_id}
                onClick={() => setSelected(s.user_id)}
                style={{
                  padding: '12px 16px', minHeight: 44,
                  borderRadius: 8,
                  border: `1px solid ${selected === s.user_id ? 'rgb(var(--c-blue-mid) / 0.5)' : 'rgb(var(--c-blue-mid) / 0.15)'}`,
                  background: selected === s.user_id ? 'rgba(37,99,235,0.15)' : 'transparent',
                  color: selected === s.user_id ? 'rgb(var(--c-ink-soft))' : 'var(--muted)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontSize: 14,
                  fontWeight: selected === s.user_id ? 700 : 400,
                }}
              >
                {s.display}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div style={{ fontSize: 12, color: 'rgb(var(--c-red-soft))', marginBottom: 12 }}>{error}</div>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={onClose}
            style={{ flex: 1, padding: '11px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={!selected || submitting}
            style={{ flex: 2, padding: '11px', minHeight: 44, borderRadius: 8, background: 'rgba(37,99,235,0.2)', border: '1px solid rgb(var(--c-blue-mid) / 0.4)', color: 'rgb(var(--c-ink-soft))', cursor: !selected || submitting ? 'not-allowed' : 'pointer', fontSize: 14, fontWeight: 700, opacity: !selected || submitting ? 0.5 : 1 }}
          >
            {submitting ? 'Sending…' : 'Hand Over'}
          </button>
        </div>
      </div>
    </div>
  )
}
