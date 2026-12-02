'use client'
import { Fragment, useCallback, useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { toDbError } from '@/lib/db/errors'
import { listAuditEvents, type AuditEvent } from '@/lib/db/audit'

const PAGE = 50
const TABLES = [
  'players', 'player_private', 'player_claims', 'user_roles', 'club_settings', 'seasons', 'competitions',
  'grounds', 'opponents', 'matches', 'articles', 'enquiries', 'orders', 'products', 'availability_windows',
]

export default function AdminAuditPage() {
  const [table, setTable] = useState('')
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<number | null>(null)

  const load = useCallback(async (t: string, before?: number) => {
    setLoading(true); setError(null)
    try {
      const rows = await listAuditEvents(createBrowserDb(), { table_name: t || undefined, page_size: PAGE, before_id: before })
      setEvents(prev => before ? [...prev, ...rows] : rows)
      setMore(rows.length === PAGE)
    } catch (e) { setError(toDbError(e).message) }
    setLoading(false)
  }, [])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
  useEffect(() => { load(table) }, [load, table])

  const last = events[events.length - 1]?.id ?? undefined

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <div className="page-hero">
        <div className="container">
          <div className="section-label">Admin</div>
          <h1>Audit Log</h1>
        </div>
      </div>
      <div className="container" style={{ paddingTop: 32, maxWidth: 1000 }}>
        <div style={{ marginBottom: 16 }}>
          <select aria-label="Filter by table" value={table} onChange={e => setTable(e.target.value)}
            style={{ padding: '8px 12px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text)', fontSize: 14, minHeight: 44 }}>
            <option value="">All tables</option>
            {TABLES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        {error && <div role="alert" style={{ color: 'var(--red)', border: '1px solid var(--red)', borderRadius: 4, padding: '10px 14px', marginBottom: 16, fontSize: 13 }}>{error}</div>}
        <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}>
          <table className="table" style={{ minWidth: 700 }}>
            <thead><tr><th>When</th><th>Table</th><th>Action</th><th>Record</th><th>Changed</th><th>Actor</th></tr></thead>
            <tbody>
              {events.map(ev => (
                <Fragment key={ev.id}>
                  <tr data-testid="audit-row" onClick={() => setOpen(open === ev.id ? null : ev.id)} style={{ cursor: 'pointer' }}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12, color: 'var(--muted)' }}>{ev.occurred_at ? new Date(ev.occurred_at).toLocaleString() : ''}</td>
                    <td style={{ fontWeight: 600 }}>{ev.table_name}</td>
                    <td>{ev.action}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: 11 }}>{ev.record_id?.slice(0, 8)}</td>
                    <td style={{ fontSize: 12, color: 'var(--muted)' }}>{(ev.changed_fields ?? []).join(', ')}</td>
                    <td style={{ fontSize: 12 }}>{ev.actor_kind === 'user' ? (ev.actor_roles ?? []).join(', ') || 'user' : ev.actor_kind ?? ev.source}</td>
                  </tr>
                  {open === ev.id && (
                    <tr>
                      <td colSpan={6}>
                        <pre style={{ fontSize: 11, whiteSpace: 'pre-wrap', margin: 0, color: 'var(--muted)' }}>
                          {JSON.stringify({ old: ev.old_values, new: ev.new_values, actor: ev.actor_user_id }, null, 2)}
                        </pre>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {!loading && events.length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: 32 }}>No events.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {loading && <div style={{ color: 'var(--muted)', marginTop: 12 }}>Loading…</div>}
        {more && !loading && <button className="btn btn-ghost" style={{ marginTop: 16 }} onClick={() => load(table, last ?? undefined)}>Load more</button>}
      </div>
    </div>
  )
}
