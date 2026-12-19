'use client'
import { useEffect, useMemo, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { toDbError } from '@/lib/db/errors'
import { listOutstandingFees, type OutstandingFee, type OutstandingStatus } from '@/lib/db/commerce'
import { OUTSTANDING_LABEL, outstandingFeesCsv } from '@/lib/outstanding-fees'

const FILTERS: (OutstandingStatus | 'all')[] = ['all', 'unpaid', 'none', 'expired', 'expiring']
const BADGE: Record<OutstandingStatus, string> = { unpaid: 'badge-gold', none: 'badge-muted', expired: 'badge-muted', expiring: 'badge-blue' }

const fmtDate = (v: string | null) =>
  v ? new Date(v).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
const fmtMoney = (c: number | null) =>
  c == null ? '—' : `R ${(c / 100).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Outstanding fees (P4-4): players whose membership is unpaid, missing, ended or ending soon; CSV export. */
export default function MembershipsAdminPage() {
  const [rows, setRows] = useState<OutstandingFee[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<OutstandingStatus | 'all'>('all')

  useEffect(() => {
    listOutstandingFees(createBrowserDb())
      .then(setRows)
      .catch(e => setError(toDbError(e).message))
  }, [])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows?.length ?? 0 }
    for (const r of rows ?? []) c[r.status] = (c[r.status] ?? 0) + 1
    return c
  }, [rows])
  const shown = useMemo(() => (rows ?? []).filter(r => filter === 'all' || r.status === filter), [rows, filter])
  const unpaidTotal = useMemo(() => (rows ?? []).reduce((t, r) => t + (r.status === 'unpaid' ? r.amount_cents ?? 0 : 0), 0), [rows])

  function download() {
    const blob = new Blob([outstandingFeesCsv(shown)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `outstanding-fees-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="container" style={{ paddingTop: 32, paddingBottom: 60 }}>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, marginBottom: 6 }}>Memberships</h1>
      <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 20 }}>
        Active players whose membership needs attention. Members get renewal reminders 30 and 7 days before their
        membership ends; renewing early adds the new year to the end of the current one.
      </p>

      {error && <p role="alert" style={{ color: 'rgb(var(--c-red-soft))', fontSize: 14 }}>{error}</p>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
        {FILTERS.map(f => (
          <button
            key={f}
            type="button"
            className={`btn ${filter === f ? 'btn-primary' : 'btn-ghost'}`}
            style={{ padding: '6px 12px', fontSize: 13 }}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? 'All' : OUTSTANDING_LABEL[f]} ({counts[f] ?? 0})
          </button>
        ))}
        <button type="button" className="btn btn-ghost" style={{ marginLeft: 'auto', padding: '6px 12px', fontSize: 13 }}
          disabled={shown.length === 0} onClick={download}>
          Download CSV
        </button>
      </div>

      {rows && counts.unpaid ? (
        <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }} data-testid="unpaid-total">
          {counts.unpaid} unpaid membership {counts.unpaid === 1 ? 'order' : 'orders'}: {fmtMoney(unpaidTotal)} outstanding.
        </p>
      ) : null}

      {!rows && !error ? (
        <p style={{ color: 'var(--muted)' }}>Loading…</p>
      ) : shown.length === 0 ? (
        <p style={{ color: 'var(--muted)' }} data-testid="fees-empty">Nothing outstanding.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="table table-stack" data-testid="outstanding-fees">
            <thead>
              <tr><th>Player</th><th>Status</th><th>Tier</th><th>Ends</th><th>Order</th><th>Amount</th></tr>
            </thead>
            <tbody>
              {shown.map(r => (
                <tr key={r.player_id}>
                  <td>{r.first_name} {r.last_name}{r.is_junior ? <span className="badge badge-muted" style={{ marginLeft: 6 }}>Junior</span> : null}</td>
                  <td><span className={`badge ${BADGE[r.status]}`}>{OUTSTANDING_LABEL[r.status]}</span></td>
                  <td data-label="Tier">{r.tier ?? '—'}</td>
                  <td data-label="Ends">{fmtDate(r.valid_until)}</td>
                  <td data-label="Order">{r.order_reference ?? '—'}</td>
                  <td data-label="Amount">{fmtMoney(r.amount_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
