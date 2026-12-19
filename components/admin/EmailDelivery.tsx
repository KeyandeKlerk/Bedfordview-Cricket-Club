'use client'
import { useCallback, useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { toDbError } from '@/lib/db/errors'
import { getEmailDeliveryStatus, listEmailFailures, retryEmail, type EmailDeliveryStatus, type EmailFailure } from '@/lib/db/content'
import { useClubStatus } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'

/** Admin view of the email outbox: on/off, queue counts, failed emails with retry. */
export default function EmailDelivery({ className = 'settings-section' }: { className?: string }) {
  const { readOnly } = useClubStatus()
  const [status, setStatus] = useState<EmailDeliveryStatus | null>(null)
  const [failures, setFailures] = useState<EmailFailure[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const db = createBrowserDb()
    const [s, f] = await Promise.all([getEmailDeliveryStatus(db), listEmailFailures(db)])
    setStatus(s)
    setFailures(f)
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
    load().catch(e => setError(toDbError(e).message))
  }, [load])

  async function retry(id: string) {
    setBusy(id); setError(null)
    try {
      await retryEmail(createBrowserDb(), id)
      await load()
    } catch (e) {
      setError(toDbError(e).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className={className} data-testid="email-delivery" id="email">
      <div className="settings-section-title">Email delivery</div>
      {error && <p role="alert" style={{ fontSize: 13, color: 'rgb(var(--c-red-soft))' }}>{error}</p>}
      {status && (
        <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 10 }}>
          {status.enabled ? (
            <>
              <span className="badge badge-lime">On</span>{' '}
              Sending as <strong style={{ color: 'var(--text)' }}>{status.from_address}</strong>.{' '}
              {status.sent_last_7_days} sent in the last 7 days, {status.pending} waiting, {status.failed} failed.
            </>
          ) : (
            <>
              <span className="badge badge-muted">Off</span>{' '}
              Emails are not set up yet; people still see every notification in the app. Your provider
              turns email on.
            </>
          )}
        </p>
      )}
      {failures.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ fontSize: 13 }}>
            <thead>
              <tr><th>To</th><th>Subject</th><th>Error</th><th /></tr>
            </thead>
            <tbody>
              {failures.map(f => (
                <tr key={f.id}>
                  <td>{f.to_email}</td>
                  <td>{f.subject}</td>
                  <td style={{ color: 'var(--muted)', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={f.last_error ?? ''}>
                    {f.last_error}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      disabled={readOnly || busy === f.id}
                      title={readOnly ? READ_ONLY_HINT : undefined}
                      onClick={() => retry(f.id)}
                    >
                      {busy === f.id ? 'Retrying…' : 'Retry'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
