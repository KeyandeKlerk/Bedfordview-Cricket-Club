import CopyButton from './CopyButton'
import PrintButton from './PrintButton'
import ShopLink from './ShopLink'
import { formatMoney } from '@/lib/shop'

export type OrderConfirmationProps = {
  variant: 'shop' | 'membership'
  reference: string
  status: string
  customerName: string | null
  items: { name: string; size: string | null; qty: number; unitCents: number }[]
  totalCents: number
  shippingAddress: string | null
  bank: { name: string | null; accountName: string | null; accountNumber: string | null; branchCode: string | null }
  currency: string
  /** Extra card in the payment column (the proof-of-payment upload). */
  proofSlot?: React.ReactNode
}

const STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Awaiting payment', paid: 'Paid', fulfilled: 'Fulfilled', cancelled: 'Cancelled', refunded: 'Refunded',
}

/** Shared confirmation view for /club/shop/order/[id], /club/membership/order/[id] and the guest /order page. */
export default function OrderConfirmation(p: OrderConfirmationProps) {
  const isMem = p.variant === 'membership'
  const pending = p.status === 'pending_payment'
  const pillClass = p.status === 'paid' || p.status === 'fulfilled' ? 'done' : pending ? '' : 'void'
  const fmt = (c: number) => formatMoney(c, p.currency)
  return (
    <>
      <style>{`
        .order-page {
          padding-top: var(--nav-h);
          min-height: 100vh;
          padding-bottom: 60px;
        }
        .order-hero {
          position: relative;
          padding: 40px 0 36px;
          border-bottom: 1px solid var(--border);
          background: linear-gradient(180deg, var(--deep) 0%, var(--black) 100%);
          overflow: hidden;
          text-align: center;
        }
        .order-hero::before {
          content: '';
          position: absolute; inset: 0;
          background: radial-gradient(ellipse at 50% 60%, rgb(var(--c-green) / 0.08) 0%, transparent 60%);
          pointer-events: none;
        }
        .order-success-icon {
          width: 56px; height: 56px; border-radius: 50%;
          background: rgb(var(--c-green) / 0.15);
          border: 1px solid rgb(var(--c-green) / 0.35);
          display: flex; align-items: center; justify-content: center;
          margin: 0 auto 16px;
        }
        .order-confirmed-label {
          font-family: var(--font-display);
          font-size: 11px; font-weight: 700;
          letter-spacing: 0.2em; text-transform: uppercase;
          color: rgb(var(--c-green-soft)); margin-bottom: 10px;
        }
        .order-ref {
          font-family: monospace;
          font-size: clamp(22px, 6vw, 40px);
          font-weight: 800; color: var(--text);
          letter-spacing: 0.04em; margin-bottom: 12px;
          word-break: break-all;
        }
        .order-sub {
          font-size: 14px; color: var(--muted); max-width: 400px; margin: 0 auto;
          line-height: 1.6; padding: 0 16px;
        }
        .order-body { padding-top: 24px; }

        /* Mobile-first: single column */
        .order-layout {
          display: grid;
          grid-template-columns: 1fr;
          gap: 0;
        }
        @media (min-width: 768px) {
          .order-layout {
            grid-template-columns: 1fr 320px;
            gap: 24px;
            align-items: start;
          }
        }

        .order-card {
          background: rgb(var(--c-card) / 0.7);
          border: 1px solid var(--border);
          border-radius: 14px;
          overflow: hidden;
          margin-bottom: 16px;
          position: relative;
        }
        .order-card::before {
          content: '';
          position: absolute; top: 0; left: 0; right: 0; height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.3), transparent);
        }
        .order-card-head {
          padding: 14px 16px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.08);
        }
        .order-card-title {
          font-family: var(--font-display);
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.2em; text-transform: uppercase;
          color: var(--muted);
        }

        /* Items list — no table, works on mobile */
        .items-list { padding: 4px 16px 0; }
        .item-row {
          display: flex; justify-content: space-between; align-items: flex-start;
          padding: 12px 0;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.06);
          gap: 12px;
        }
        .item-row:last-child { border-bottom: none; }
        .item-name {
          font-size: 14px; color: var(--text); font-weight: 600;
          flex: 1; line-height: 1.4;
        }
        .item-meta { font-size: 12px; color: var(--muted); margin-top: 3px; }
        .item-price {
          font-family: var(--font-display);
          font-size: 14px; font-weight: 700;
          color: rgb(var(--c-blue-bright)); flex-shrink: 0;
        }
        .items-total {
          display: flex; justify-content: space-between; align-items: center;
          padding: 14px 16px;
          border-top: 1px solid rgb(var(--c-blue-mid) / 0.12);
          background: rgba(37,99,235,0.04);
        }
        .items-total-label {
          font-family: var(--font-display);
          font-size: 11px; font-weight: 700;
          letter-spacing: 0.1em; text-transform: uppercase;
          color: var(--muted);
        }
        .items-total-value {
          font-family: var(--font-display);
          font-size: 22px; font-weight: 800;
          color: rgb(var(--c-blue-bright));
        }

        /* Bank details card */
        .bank-card {
          background: linear-gradient(135deg, rgba(37,99,235,0.1) 0%, rgba(14,165,233,0.06) 100%);
          border: 1px solid rgb(var(--c-blue-mid) / 0.28);
          border-radius: 14px;
          padding: 20px 18px;
          margin-bottom: 16px;
        }
        .bank-card-title {
          font-family: var(--font-display);
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.2em; text-transform: uppercase;
          color: var(--accent-text); margin-bottom: 16px;
          display: flex; align-items: center; gap: 8px;
        }
        .bank-card-title::before {
          content: '';
          display: inline-block;
          width: 14px; height: 1px; background: var(--accent-text);
        }
        .bank-row {
          display: flex; justify-content: space-between; align-items: baseline;
          padding: 10px 0;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.08);
          gap: 8px;
        }
        .bank-row:last-child { border-bottom: none; }
        .bank-label {
          font-family: var(--font-display);
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.12em; text-transform: uppercase;
          color: var(--muted); flex-shrink: 0;
        }
        .bank-value {
          font-family: monospace;
          font-size: 14px; font-weight: 600;
          color: var(--text);
          text-align: right; word-break: break-all;
        }

        /* Reference block — prominent, screenshottable */
        .reference-block {
          margin-top: 16px;
          background: rgba(37,99,235,0.12);
          border: 1px solid rgb(var(--c-blue-mid) / 0.35);
          border-radius: 10px;
          padding: 16px;
          text-align: center;
        }
        .reference-instruction {
          font-size: 12px; color: var(--muted);
          margin-bottom: 10px; line-height: 1.5;
        }
        .reference-value {
          font-family: monospace;
          font-size: clamp(18px, 4vw, 26px);
          font-weight: 800;
          color: rgb(var(--c-ink-soft));
          letter-spacing: 0.06em;
          word-break: break-all;
          margin-bottom: 14px;
          line-height: 1.3;
        }

        .action-btns {
          display: flex; flex-direction: column; gap: 10px;
          margin-top: 16px;
        }
        .action-btn {
          display: inline-flex; align-items: center; justify-content: center; gap: 8px;
          padding: 13px 20px; border-radius: 9px;
          border: 1px solid var(--border);
          background: rgb(var(--c-veil) / 0.02);
          color: var(--muted);
          font-family: var(--font-display);
          font-size: 13px; font-weight: 700;
          cursor: pointer; transition: all 0.15s;
          min-height: 48px;
          text-decoration: none;
        }
        .action-btn:hover { border-color: rgb(var(--c-blue-mid) / 0.3); color: var(--text); }

        @media print {
          .no-print { display: none !important; }
          body { background: white !important; color: black !important; }
        }
      
        .pending-note {
          background: rgb(var(--c-gold) / 0.08);
          border: 1px solid rgb(var(--c-gold) / 0.25);
          border-radius: 12px;
          padding: 16px;
          margin-bottom: 16px;
          display: flex; gap: 12px; align-items: flex-start;
        }
        .status-pill {
          display: inline-block; padding: 3px 10px; border-radius: 10px;
          font-family: var(--font-display); font-size: 10px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          background: rgb(var(--c-gold) / 0.12); border: 1px solid rgb(var(--c-gold) / 0.3); color: rgb(var(--c-amber));
          margin-bottom: 12px;
        }
        .status-pill.done { background: rgb(var(--c-green) / 0.12); border-color: rgb(var(--c-green) / 0.3); color: rgb(var(--c-green-soft)); }
        .status-pill.void { background: rgb(var(--c-red) / 0.1); border-color: rgb(var(--c-red) / 0.28); color: rgb(var(--c-red-soft)); }
`}</style>

      <div className="order-page">
        <div className="order-hero">
          <div className="container" style={{ position: 'relative', zIndex: 1 }}>
            <div className="order-success-icon">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="rgb(var(--c-green))" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </div>
            <div className="order-confirmed-label">{isMem ? 'Membership Application Received' : 'Order Confirmed'}</div>
            <div className="order-ref" data-testid="order-reference">{p.reference}</div>
            <div className={`status-pill ${pillClass}`} data-testid="order-status">{STATUS_LABEL[p.status] ?? p.status}</div>
            <p className="order-sub">
              Thank you{p.customerName ? `, ${p.customerName}` : ''}! {isMem ? 'Your membership application has been received.' : 'Your order has been received.'}
              {pending ? ' Please complete payment via EFT using the details below.' : ''}
            </p>
          </div>
        </div>

        <div className="order-body">
          <div className="container">
            <div className="order-layout">
              <div>
                {isMem && pending && (
                  <div className="pending-note">
                    <span style={{ fontSize: 20, flexShrink: 0 }}>⏳</span>
                    <div>
                      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: 'rgb(var(--c-amber))', marginBottom: 4, fontSize: 14 }}>
                        Pending Activation
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
                        Your membership will be activated within 1 business day of your EFT payment clearing.
                        You will not need to do anything else after paying.
                      </div>
                    </div>
                  </div>
                )}

                <div className="order-card">
                  <div className="order-card-head">
                    <div className="order-card-title">{isMem ? 'Membership Details' : 'Order Items'}</div>
                  </div>
                  <div className="items-list">
                    {p.items.map((item, idx) => (
                      <div key={idx} className="item-row">
                        <div>
                          <div className="item-name">{item.name}</div>
                          <div className="item-meta">
                            {isMem ? '1 Season' : `${item.size ? `Size: ${item.size} · ` : ''}Qty: ${item.qty}`}
                          </div>
                        </div>
                        <div className="item-price">{fmt(item.unitCents * item.qty)}</div>
                      </div>
                    ))}
                  </div>
                  <div className="items-total">
                    <span className="items-total-label">Total</span>
                    <span className="items-total-value">{fmt(p.totalCents)}</span>
                  </div>
                </div>

                {p.shippingAddress && (
                  <div className="order-card">
                    <div className="order-card-head">
                      <div className="order-card-title">Delivery Address</div>
                    </div>
                    <div style={{ padding: '14px 16px', fontSize: 14, color: 'var(--text)', lineHeight: 1.8, whiteSpace: 'pre-line' }}>
                      {p.shippingAddress}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div className="bank-card">
                  <div className="bank-card-title">EFT Payment Details</div>
                  <div className="bank-row">
                    <span className="bank-label">Bank</span>
                    <span className="bank-value">{p.bank.name ?? '—'}</span>
                  </div>
                  <div className="bank-row">
                    <span className="bank-label">Account Name</span>
                    <span className="bank-value">{p.bank.accountName ?? '—'}</span>
                  </div>
                  <div className="bank-row">
                    <span className="bank-label">Account No</span>
                    <span className="bank-value">{p.bank.accountNumber ?? '—'}</span>
                  </div>
                  <div className="bank-row">
                    <span className="bank-label">Branch Code</span>
                    <span className="bank-value">{p.bank.branchCode ?? '—'}</span>
                  </div>
                  <div className="bank-row" style={{ borderBottom: 'none' }}>
                    <span className="bank-label">Amount</span>
                    <span className="bank-value" style={{ color: 'rgb(var(--c-blue-bright))', fontSize: 16 }}>{fmt(p.totalCents)}</span>
                  </div>

                  <div className="reference-block">
                    <div className="reference-instruction">
                      Use your reference as the payment reference:
                    </div>
                    <div className="reference-value">{p.reference}</div>
                    <CopyButton text={p.reference} />
                  </div>
                </div>

                {p.proofSlot}

                <div className="action-btns no-print">
                  <PrintButton />
                  <ShopLink className="action-btn">
                    {isMem ? 'Back to Membership' : 'Continue Shopping'}
                  </ShopLink>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
