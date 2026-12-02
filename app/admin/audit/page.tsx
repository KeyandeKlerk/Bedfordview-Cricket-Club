'use client'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { toDbError } from '@/lib/db/errors'
import { listAuditEvents, type AuditEvent } from '@/lib/db/audit'
import { dateBounds, resolveActor } from '@/lib/audit/filters'
import { listAccountsAction } from '../users/actions'

const PAGE = 50
const TABLES = [
  'players', 'player_private', 'player_claims', 'user_roles', 'club_settings', 'seasons', 'competitions',
  'grounds', 'opponents', 'matches', 'articles', 'enquiries', 'orders', 'products', 'availability_windows',
]

export default function AdminAuditPage() {
  const [table, setTable] = useState('')
  const [actorInput, setActorInput] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [accounts, setAccounts] = useState<{ id: string; email: string | null }[]>([])
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const reqSeq = useRef(0)

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
  useEffect(() => { listAccountsAction().then(r => { if (r.ok) setAccounts(r.data) }) }, [])

  const actor = resolveActor(actorInput, accounts)
  const actorId = actor.kind === 'found' ? actor.id : undefined
  const actorUnknown = actor.kind === 'unknown'

  const load = useCallback(async (before?: number) => {
    const seq = ++reqSeq.current
    setLoading(true); setError(null)
    if (!before) { setEvents([]); setMore(false) }
    try {
      const rows = await listAuditEvents(createBrowserDb(), {
        table_name: table || undefined, actor: actorId, ...dateBounds(from, to), page_size: PAGE, before_id: before,
      })
      if (seq !== reqSeq.current) return // a newer filter/page request superseded this one
      setEvents(prev => before ? [...prev, ...rows] : rows)
      setMore(rows.length === PAGE)
    } catch (e) {
      if (seq === reqSeq.current) setError(toDbError(e).message)
    }
    if (seq === reqSeq.current) setLoading(false)
  }, [table, actorId, from, to])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- reload whenever a filter changes
  useEffect(() => { if (!actorUnknown) load() }, [load, actorUnknown])

  const last = events[events.length - 1]?.id ?? undefined
  const field = { padding: '8px 12px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text)', fontSize: 14, minHeight: 44 } as const

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <div className="page-hero">
        <div className="container">
          <div className="section-label">Admin</div>
          <h1>Audit Log</h1>
        </div>
      </div>
      <div className="container" style={{ paddingTop: 32, maxWidth: 1000 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 16 }}>
          <select aria-label="Filter by table" value={table} onChange={e => setTable(e.target.value)} style={field}>
            <option value="">All tables</option>
            {TABLES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <div>
            <input aria-label="Filter by actor" list="audit-actors" placeholder="Actor (account email)" value={actorInput}
              onChange={e => setActorInput(e.target.value)} style={{ ...field, minWidth: 240 }} />
            <datalist id="audit-actors">{accounts.map(a => <option key={a.id} value={a.email ?? a.id} />)}</datalist>
          </div>
          <label style={{ fontSize: 12, color: 'var(--muted)' }}>From
            <input aria-label="From date" type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} style={{ ...field, display: 'block' }} />
          </label>
          <label style={{ fontSize: 12, color: 'var(--muted)' }}>To
            <input aria-label="To date" type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} style={{ ...field, display: 'block' }} />
          </label>
          {(table || actorInput || from || to) && (
            <button className="btn btn-ghost" onClick={() => { setTable(''); setActorInput(''); setFrom(''); setTo('') }}>Clear</button>
          )}
        </div>
        {actorUnknown && <div role="alert" style={{ color: 'var(--red)', fontSize: 13, marginBottom: 12 }}>No account matches that actor.</div>}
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
              {!loading && !actorUnknown && events.length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: 32 }}>No events.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {loading && <div style={{ color: 'var(--muted)', marginTop: 12 }}>Loading…</div>}
        {more && !loading && <button className="btn btn-ghost" style={{ marginTop: 16 }} onClick={() => load(last ?? undefined)}>Load more</button>}
      </div>
    </div>
  )
}
