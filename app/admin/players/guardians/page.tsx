'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useClubStatus, useWords } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { inviteGuardian, listGuardianInvites, remindGuardians, type GuardianInvite } from '@/lib/db/people'
import { createBrowserDb } from '@/lib/supabase/browser'

const STATUS: Record<GuardianInvite['status'], { label: string; badge: string }> = {
  no_email: { label: 'No address', badge: 'badge-muted' },
  invited: { label: 'Waiting', badge: 'badge-gold' },
  declined: { label: 'Declined', badge: 'badge-red' },
}

export default function GuardiansPage() {
  const w = useWords()
  const { readOnly } = useClubStatus()
  const ro = readOnly ? READ_ONLY_HINT : undefined
  const [rows, setRows] = useState<GuardianInvite[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<{ id: string; email: string } | null>(null)

  const load = useCallback(() => listGuardianInvites(createBrowserDb()).then(setRows).catch((e) => setError(toDbError(e).message)), [])
  useEffect(() => { void load() }, [load])

  async function run(write: () => Promise<string>) {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      setMessage(await write())
      setEditing(null)
      await load()
    } catch (e) { setError(toDbError(e).message) }
    setBusy(false)
  }
  const NOT_SENT = 'Saved, but no email went out: email is not set up here. The guardian can sign up with this address and confirm on the dashboard.'
  const send = (r: GuardianInvite, email: string) => run(async () => (await inviteGuardian(createBrowserDb(), r.player_id, email)) ? `Email sent to ${email.trim()}.` : NOT_SENT)
  const remindAll = () => run(async () => {
    const n = await remindGuardians(createBrowserDb())
    return n === 0 ? 'Nobody to remind: everyone was emailed in the last 24 hours, or email is not set up.' : `${n} ${n === 1 ? 'reminder' : 'reminders'} sent.`
  })
  const waiting = rows?.filter((r) => r.status === 'invited').length ?? 0

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <div className="page-hero"><div className="container">
        <div className="section-label"><Link href="/admin/players">{w.People}</Link></div>
        <h1>Guardian Consent</h1>
        <p style={{ marginTop: 12, fontSize: 15 }}>Children whose parent or guardian still has to agree. Those added by an import show to visitors as “Junior player” until then. You can pick and score them as usual.</p>
      </div></div>
      <div className="container" style={{ maxWidth: 900, paddingTop: 32 }}>
        {error && <div role="alert" style={{ color: 'var(--red)', marginBottom: 16 }}>{error}</div>}
        {message && <div role="status" style={{ color: 'rgb(var(--c-green-bright))', marginBottom: 16 }}>{message}</div>}
        {rows === null ? (!error && <p style={{ color: 'var(--muted)' }}>Loading…</p>) : rows.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>Nobody is waiting. <Link href="/admin/players/import" style={{ color: 'var(--accent-text)' }}>Import {w.people}</Link> to invite their guardians.</p>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
              <strong>{rows.length} still to agree</strong>
              {waiting > 0 && <button className="btn btn-primary" onClick={remindAll} disabled={busy || readOnly} title={ro}>Remind everyone waiting</button>}
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
              {rows.map((r) => {
                const name = `${r.first_name} ${r.last_name}`
                return (
                  <li key={r.player_id} aria-label={name} style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 6, padding: 14 }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                        <strong>{name}</strong> <span className={`badge ${STATUS[r.status].badge}`}>{STATUS[r.status].label}</span>
                        <div style={{ color: 'var(--muted)', fontSize: 13, overflowWrap: 'anywhere' }}>
                          {!r.waiting && 'Already shown to visitors · '}
                          {[r.teams.join(', '), r.email, r.emailed_at && `emailed ${new Date(r.emailed_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}`].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      {editing?.id !== r.player_id && (
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {r.status === 'invited' && r.email && <button className="btn btn-ghost" disabled={busy || readOnly} title={ro} onClick={() => send(r, r.email!)} aria-label={`Send again for ${name}`}>Send again</button>}
                          <button className="btn btn-ghost" disabled={busy || readOnly} title={ro} onClick={() => setEditing({ id: r.player_id, email: r.email ?? '' })} aria-label={`${r.email ? 'Change address' : 'Add address'} for ${name}`}>{r.email ? 'Change address' : 'Add address'}</button>
                        </div>
                      )}
                    </div>
                    {editing?.id === r.player_id && (
                      <form onSubmit={(e) => { e.preventDefault(); void send(r, editing.email) }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                        <input type="email" required autoFocus aria-label={`Guardian email for ${name}`} value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                          style={{ flex: '1 1 220px', minHeight: 44, padding: '8px 12px', fontSize: 16, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text)' }} />
                        <button className="btn btn-primary" disabled={busy || readOnly}>Send invitation</button>
                        <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)} disabled={busy}>Cancel</button>
                      </form>
                    )}
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
