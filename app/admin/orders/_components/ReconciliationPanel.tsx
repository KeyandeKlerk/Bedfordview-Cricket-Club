import { METHOD_LABEL, formatDate, formatPrice } from '../_lib/orders'
import { ageDays } from '../_lib/reconciliation'
import type { OrdersState } from '../_lib/useOrders'
import { ProofBadge } from './ProofView'

/** Payments received in a date range (by payment date) with totals per method, and orders unpaid for N days. */
export function ReconciliationPanel({ o }: { o: OrdersState }) {
  const { recon, unpaidOld, reconFrom, setReconFrom, reconTo, setReconTo, unpaidDays, setUnpaidDays, reconExportHref, loading } = o
  const now = new Date()
  return (
    <div data-testid="reconciliation">
      <div className="filters-bar">
        <div className="filters-row-2">
          <label className="recon-label">Paid from
            <input className="date-input" type="date" value={reconFrom} onChange={(e) => setReconFrom(e.target.value)} />
          </label>
          <label className="recon-label">to
            <input className="date-input" type="date" value={reconTo} onChange={(e) => setReconTo(e.target.value)} />
          </label>
          <a className="btn btn-ghost" href={reconExportHref} download>Export payments CSV</a>
        </div>
      </div>

      <div className="stats-row" data-testid="recon-totals">
        <div className="stat-card">
          <div className="stat-card-value">{formatPrice(recon.receivedCents)}</div>
          <div className="stat-card-label">Received</div>
          <div className="stat-card-sub">{recon.count} payment{recon.count !== 1 ? 's' : ''}</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-value">{formatPrice(recon.expectedCents)}</div>
          <div className="stat-card-label">Order totals</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-value" style={recon.varianceCents !== 0 ? { color: 'rgb(var(--c-amber))' } : undefined}>{formatPrice(recon.varianceCents)}</div>
          <div className="stat-card-label">Variance</div>
          <div className="stat-card-sub">{recon.mismatches} differ{recon.mismatches === 1 ? 's' : ''} from the total</div>
        </div>
        {recon.byMethod.map((m) => (
          <div className="stat-card" key={m.method}>
            <div className="stat-card-value">{formatPrice(m.receivedCents)}</div>
            <div className="stat-card-label">{METHOD_LABEL[m.method] ?? m.method}</div>
            <div className="stat-card-sub">{m.count} payment{m.count !== 1 ? 's' : ''}</div>
          </div>
        ))}
      </div>
      {recon.refunded > 0 && (
        <p style={{ color: 'var(--muted)', fontSize: 12 }}>{recon.refunded} order{recon.refunded !== 1 ? 's' : ''} paid in this range {recon.refunded !== 1 ? 'were' : 'was'} refunded and {recon.refunded !== 1 ? 'are' : 'is'} not counted.</p>
      )}

      <div className="ord-table-wrap recon-table" style={{ display: 'block', marginBottom: 24 }}>
        <table className="ord-table" style={{ minWidth: 0 }}>
          <thead>
            <tr><th>Date</th><th>Reference</th><th>Customer</th><th>Method</th><th>Bank ref</th><th>Received</th><th>Order total</th><th>Note</th></tr>
          </thead>
          <tbody>
            {loading ? null : recon.rows.length === 0 ? (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>No payments in this range.</td></tr>
            ) : recon.rows.map((r) => (
              <tr key={r.id} data-testid="recon-row">
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(r.payment_date!)}</td>
                <td><span className="ord-ref">{r.reference}</span></td>
                <td>{r.customer_name}</td>
                <td>{METHOD_LABEL[r.payment_method ?? ''] ?? r.payment_method}</td>
                <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{r.payment_ref ?? ''}</td>
                <td style={{ whiteSpace: 'nowrap', fontWeight: 700, color: r.payment_amount_cents !== r.amount_total_cents ? 'rgb(var(--c-amber))' : 'rgb(var(--c-blue-bright))' }}>{formatPrice(r.payment_amount_cents ?? 0)}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatPrice(r.amount_total_cents)}</td>
                <td style={{ color: 'var(--muted)', fontSize: 12 }}>{r.payment_note ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="filters-bar" style={{ borderBottom: 'none', paddingBottom: 0 }}>
        <label className="recon-label" style={{ fontFamily: 'var(--font-display)', fontWeight: 700 }}>
          Unpaid for at least
          <input
            className="date-input" type="number" min={0} max={3650} value={unpaidDays} style={{ width: 80 }}
            onChange={(e) => setUnpaidDays(Math.max(0, Math.min(3650, Math.floor(Number(e.target.value) || 0))))}
          />
          days
        </label>
      </div>
      <div className="ord-table-wrap" style={{ display: 'block' }}>
        <table className="ord-table" style={{ minWidth: 0 }} data-testid="recon-unpaid">
          <thead><tr><th>Reference</th><th>Customer</th><th>Placed</th><th>Waiting</th><th>Total</th><th>Proof</th></tr></thead>
          <tbody>
            {loading ? null : unpaidOld.length === 0 ? (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>Nothing unpaid for {unpaidDays} days or more.</td></tr>
            ) : unpaidOld.map((r) => (
              <tr key={r.id} data-testid="unpaid-row">
                <td><span className="ord-ref">{r.reference}</span></td>
                <td>{r.customer_name}<div style={{ fontSize: 11, color: 'var(--muted)' }}>{r.customer_email}</div></td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(r.created_at)}</td>
                <td>{ageDays(r.created_at, now)} days</td>
                <td style={{ whiteSpace: 'nowrap', fontWeight: 700, color: 'rgb(var(--c-blue-bright))' }}>{formatPrice(r.amount_total_cents)}</td>
                <td>{r.proof_uploaded_at ? <ProofBadge order={r} /> : <span style={{ color: 'var(--muted)' }}>none</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
