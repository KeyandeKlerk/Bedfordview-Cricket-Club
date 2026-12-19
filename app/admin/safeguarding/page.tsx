'use client'
import { useCallback, useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import {
  deleteSafeguardingCheck, listChecksFor, listSafeguardingOverview, saveSafeguardingCheck,
  type SafeguardingSubject,
} from '@/lib/db/safeguarding'
import { CHECK_TYPES, checkLabel, type CheckType } from '@/lib/safeguarding'
import StatusBadge from '@/components/safeguarding/StatusBadge'
import DialogFrame from '@/components/ui/DialogFrame'
import { useConfirm } from '@/components/ui/ConfirmDialog'

type Form = {
  subject: SafeguardingSubject | 'volunteer'
  checkId: string | null
  checkType: CheckType
  reference: string
  issuedOn: string
  expiresOn: string
  notes: string
  volunteerName: string
}
type HistoryRow = Awaited<ReturnType<typeof listChecksFor>>[number]

const fmt = (d: string | null) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No expiry')
const today = () => new Date().toISOString().slice(0, 10)

export default function AdminSafeguardingPage() {
  const { readOnly } = useClubStatus()
  const ro = { disabled: readOnly, title: readOnly ? READ_ONLY_HINT : undefined }
  const [confirmDialog, confirm] = useConfirm()
  const [subjects, setSubjects] = useState<SafeguardingSubject[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [history, setHistory] = useState<{ key: string; rows: HistoryRow[] } | null>(null)

  const load = useCallback(async () => {
    try { setSubjects(await listSafeguardingOverview(createBrowserDb())) } catch (e) { setError(toDbError(e).message) }
    setLoading(false)
  }, [])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
    load()
  }, [load])

  const keyOf = (s: SafeguardingSubject) => s.subject_user_id ?? `v:${s.volunteer_name}`

  function openNew(subject: SafeguardingSubject | 'volunteer', type?: CheckType) {
    setForm({ subject, checkId: null, checkType: type ?? 'nrso', reference: '', issuedOn: today(), expiresOn: '', notes: '', volunteerName: '' })
    setFormError(null)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!form) return
    if (form.subject === 'volunteer' && !form.volunteerName.trim()) { setFormError('Enter the volunteer’s name.'); return }
    if (!form.issuedOn) { setFormError('Enter the date the check was issued.'); return }
    setSaving(true); setFormError(null)
    try {
      const s = form.subject
      await saveSafeguardingCheck(createBrowserDb(), {
        checkId: form.checkId,
        subjectUserId: s === 'volunteer' ? null : s.subject_user_id,
        volunteerName: s === 'volunteer' ? form.volunteerName : s.subject_user_id ? null : s.volunteer_name,
        checkType: form.checkType, reference: form.reference || null, issuedOn: form.issuedOn,
        expiresOn: form.expiresOn || null, notes: form.notes || null,
      })
      setForm(null)
      setHistory(null)
      await load()
    } catch (err) { setFormError(toDbError(err).message) }
    setSaving(false)
  }

  async function showHistory(s: SafeguardingSubject) {
    const key = keyOf(s)
    if (history?.key === key) { setHistory(null); return }
    try {
      setHistory({ key, rows: await listChecksFor(createBrowserDb(), { userId: s.subject_user_id, volunteerName: s.volunteer_name }) })
    } catch (e) { setError(toDbError(e).message) }
  }

  async function remove(s: SafeguardingSubject, row: HistoryRow) {
    if (!(await confirm({ message: `Remove this ${checkLabel(row.check_type)} record for ${s.display_name}?`, confirmLabel: 'Remove', danger: true }))) return
    try {
      await deleteSafeguardingCheck(createBrowserDb(), row.id)
      setHistory(null)
      await load()
    } catch (e) { setError(toDbError(e).message) }
  }

  function amend(s: SafeguardingSubject, row: HistoryRow) {
    setForm({ subject: s, checkId: row.id, checkType: row.check_type as CheckType, reference: row.reference ?? '', issuedOn: row.issued_on, expiresOn: row.expires_on ?? '', notes: row.notes ?? '', volunteerName: '' })
    setFormError(null)
  }

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      {confirmDialog}
      <div className="page-hero"><div className="container">
        <div className="section-label">Admin</div>
        <h1>Safeguarding</h1>
        <p style={{ color: 'var(--muted)', marginTop: 8 }}>Vetting checks for coaches and volunteers who work with juniors. Visible to admins and to each person for their own record.</p>
      </div></div>
      <div className="container" style={{ paddingTop: 24, maxWidth: 900 }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <button type="button" className="btn btn-ghost" onClick={() => openNew('volunteer')} {...ro}>Add a volunteer check</button>
        </div>
        {error && <p role="alert" style={{ color: 'var(--red)' }}>{error}</p>}
        {loading ? <p>Loading…</p> : subjects.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>No coaches or volunteers yet. Grant the coach role in Accounts, or add a volunteer.</p>
        ) : subjects.map((s) => (
          <section key={keyOf(s)} className="card" data-testid="sg-subject" style={{ padding: 16, marginBottom: 12 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 16 }}>{s.display_name}</strong>
              <span className="badge badge-muted">{s.subject_user_id ? (s.is_coach ? 'Coach' : 'Account') : 'Volunteer'}</span>
              <StatusBadge status={s.status} />
              <span style={{ flex: 1 }} />
              <button type="button" className="btn btn-ghost" onClick={() => showHistory(s)} aria-expanded={history?.key === keyOf(s)}>History</button>
              <button type="button" className="btn btn-primary" onClick={() => openNew(s)} {...ro}>Record check</button>
            </div>
            {s.email && <div style={{ color: 'var(--muted)', fontSize: 13 }}>{s.email}</div>}
            <div style={{ overflowX: 'auto' }}>
              <table className="table table-stack" style={{ marginTop: 10 }}>
                <thead><tr><th>Check</th><th>Reference</th><th>Issued</th><th>Expires</th><th>Status</th><th>Verified by</th></tr></thead>
                <tbody>
                  {s.checks.map((c) => (
                    <tr key={c.id}>
                      <td>{checkLabel(c.check_type)}</td><td data-label="Reference">{c.reference ?? '—'}</td><td data-label="Issued">{fmt(c.issued_on)}</td><td data-label="Expires">{fmt(c.expires_on)}</td>
                      <td><StatusBadge status={c.status} /></td><td data-label="Verified by">{c.verified_by_name ?? '—'} · {fmt(c.verified_on)}</td>
                    </tr>
                  ))}
                  {s.missing.map((t) => (
                    <tr key={t}>
                      <td>{checkLabel(t)}</td><td>—</td><td>—</td><td>—</td><td><StatusBadge status="missing" /></td>
                      <td><button type="button" className="btn btn-ghost" style={{ padding: '2px 10px', minHeight: 28 }} onClick={() => openNew(s, t)} {...ro}>Record</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {history?.key === keyOf(s) && (
              <div style={{ marginTop: 10 }} data-testid="sg-history">
                <h3 style={{ fontSize: 13, margin: '0 0 6px' }}>Every record</h3>
                {history.rows.map((r) => (
                  <div key={r.id} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, padding: '4px 0', borderTop: '1px solid var(--border)' }}>
                    <span style={{ flex: 1 }}>{checkLabel(r.check_type)} · issued {fmt(r.issued_on)} · expires {fmt(r.expires_on)}</span>
                    <button type="button" className="btn btn-ghost" onClick={() => amend(s, r)} {...ro}>Edit</button>
                    <button type="button" className="btn btn-ghost" onClick={() => remove(s, r)} {...ro}>Remove</button>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>

      {form && (
        <div className="ui-dialog-overlay" onClick={(e) => { if (e.target === e.currentTarget) setForm(null) }}>
          <DialogFrame className="ui-dialog" label="Record safeguarding check" onClose={() => setForm(null)}>
            <form onSubmit={save} style={{ display: 'grid', gap: 10 }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 16, margin: 0 }}>
                {form.checkId ? 'Edit check' : 'Record check'}{form.subject !== 'volunteer' ? ` for ${form.subject.display_name}` : ' for a volunteer'}
              </h2>
              {form.subject === 'volunteer' && (
                <label>Volunteer name
                  <input className="input" value={form.volunteerName} maxLength={120} onChange={(e) => setForm({ ...form, volunteerName: e.target.value })} />
                </label>
              )}
              <label>Check
                <select className="select" value={form.checkType} onChange={(e) => setForm({ ...form, checkType: e.target.value as CheckType })}>
                  {CHECK_TYPES.map((t) => <option key={t} value={t}>{checkLabel(t)}</option>)}
                </select>
              </label>
              <label>Reference or certificate number
                <input className="input" value={form.reference} maxLength={120} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
              </label>
              <label>Issued
                <input className="input" type="date" value={form.issuedOn} max={today()} onChange={(e) => setForm({ ...form, issuedOn: e.target.value })} />
              </label>
              <label>Expires (leave empty if it does not expire)
                <input className="input" type="date" value={form.expiresOn} min={form.issuedOn} onChange={(e) => setForm({ ...form, expiresOn: e.target.value })} />
              </label>
              <label>Notes
                <input className="input" value={form.notes} maxLength={500} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </label>
              {formError && <p role="alert" style={{ color: 'var(--red)', fontSize: 13, margin: 0 }}>{formError}</p>}
              <div className="ui-dialog-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving || readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>{saving ? 'Saving…' : 'Save'}</button>
              </div>
            </form>
          </DialogFrame>
        </div>
      )}
    </div>
  )
}
