'use client'
import { useCallback, useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { listEnquiries, updateEnquiryStatus, type Enquiry, type EnquiryStatus } from '@/lib/db/content'

const FILTERS: { value: EnquiryStatus | ''; label: string }[] = [
  { value: '', label: 'All' }, { value: 'new', label: 'New' }, { value: 'handled', label: 'Handled' }, { value: 'spam', label: 'Spam' },
]

export default function AdminEnquiriesPage() {
  const { readOnly } = useClubStatus()
  const [status, setStatus] = useState<EnquiryStatus | ''>('new')
  const [rows, setRows] = useState<Enquiry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (s: EnquiryStatus | '') => {
    setLoading(true); setError(null)
    try { setRows(await listEnquiries(createBrowserDb(), { status: s || undefined })) }
    catch (e) { setError(toDbError(e).message) }
    setLoading(false)
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
  useEffect(() => { load(status) }, [load, status])

  async function mark(id: string, s: EnquiryStatus) {
    setError(null)
    try {
      await updateEnquiryStatus(createBrowserDb(), id, s)
      setRows(prev => status ? prev.filter(r => r.id !== id) : prev.map(r => r.id === id ? { ...r, status: s } : r))
    } catch (e) { setError(toDbError(e).message) }
  }
  const ro = { disabled: readOnly, title: readOnly ? READ_ONLY_HINT : undefined }

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <div className="page-hero">
        <div className="container">
          <div className="section-label">Admin</div>
          <h1>Enquiries</h1>
        </div>
      </div>
      <div className="container" style={{ paddingTop: 32, maxWidth: 800 }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
          {FILTERS.map(f => (
            <button key={f.value} className={status === f.value ? 'btn btn-primary' : 'btn btn-ghost'} style={{ fontSize: 13 }} onClick={() => setStatus(f.value)}>{f.label}</button>
          ))}
        </div>
        {error && <div role="alert" style={{ color: 'var(--red)', border: '1px solid var(--red)', borderRadius: 4, padding: '10px 14px', marginBottom: 16, fontSize: 13 }}>{error}</div>}
        {loading ? <div style={{ color: 'var(--muted)' }}>Loading…</div>
          : rows.length === 0 ? <div style={{ color: 'var(--muted)', textAlign: 'center', padding: '40px 0' }}>No enquiries.</div>
          : rows.map(r => (
            <div key={r.id} data-testid="enquiry" style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 4, padding: 20, marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
                <div style={{ fontWeight: 700 }}>{r.subject || '(no subject)'}</div>
                <span className={`badge ${r.status === 'new' ? 'badge-gold' : 'badge-muted'}`}>{r.status}</span>
              </div>
              <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 10 }}>
                {r.name} · <a href={`mailto:${r.email}`} style={{ color: 'var(--blue-mid)' }}>{r.email}</a>{r.phone ? ` · ${r.phone}` : ''} · {new Date(r.created_at).toLocaleString()}
              </div>
              <p style={{ fontSize: 14, whiteSpace: 'pre-wrap', margin: '0 0 12px' }}>{r.message}</p>
              <div style={{ display: 'flex', gap: 8 }}>
                {r.status !== 'handled' && <button className="btn btn-primary" style={{ fontSize: 12, padding: '4px 12px' }} {...ro} onClick={() => mark(r.id, 'handled')}>Mark handled</button>}
                {r.status !== 'spam' && <button className="btn btn-ghost" style={{ fontSize: 12, padding: '4px 12px' }} {...ro} onClick={() => mark(r.id, 'spam')}>Spam</button>}
                {r.status !== 'new' && <button className="btn btn-ghost" style={{ fontSize: 12, padding: '4px 12px' }} {...ro} onClick={() => mark(r.id, 'new')}>Reopen</button>}
              </div>
            </div>
          ))}
      </div>
    </div>
  )
}
