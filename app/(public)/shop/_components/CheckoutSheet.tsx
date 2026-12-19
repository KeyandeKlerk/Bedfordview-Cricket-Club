import DialogFrame from '@/components/ui/DialogFrame'
import { useId } from 'react'

import type { ShopState } from '../_lib/useShop'

export function CheckoutSheet({ shop }: { shop: ShopState }) {
  const uid = useId()
  const { userId, readOnly, roTitle, formatPrice, cart, setCheckoutOpen, submitting, submitError, buyers, orderingForPlayerId, setOrderingForPlayerId, form, setForm, cartTotal, handleCheckout } = shop
  return (
    <div
      className="checkout-overlay"
      onClick={e => { if (e.target === e.currentTarget) setCheckoutOpen(false) }}
    >
      <DialogFrame className="checkout-sheet" label="Complete your order" onClose={() => setCheckoutOpen(false)}>
        <div className="checkout-title">Complete Your Order</div>

        {/* Order summary */}
        <div className="checkout-summary">
          <div className="checkout-summary-title">Order Summary</div>
          {cart.map(item => (
            <div key={`${item.productId}-${item.size}`} className="checkout-summary-item">
              <span>{item.name}{item.size ? ` (${item.size})` : ''} ×{item.qty}</span>
              <span>{formatPrice(item.unitCents * item.qty)}</span>
            </div>
          ))}
          <div className="checkout-summary-total">
            <span>Total</span>
            <span>{formatPrice(cartTotal)}</span>
          </div>
        </div>

        <form onSubmit={handleCheckout}>
          {userId && buyers.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <label htmlFor={`${uid}-1`}>Who is this order for?</label>
              <select id={`${uid}-1`} className="input" value={orderingForPlayerId ?? ''} onChange={e => setOrderingForPlayerId(e.target.value || null)}>
                {buyers.map(d => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
          )}
          <div className="form-section-label">Contact Details</div>
          <div style={{ marginBottom: 14 }}>
            <label htmlFor={`${uid}-2`}>Full Name</label>
            <input id={`${uid}-2`}
              className="input"
              required
              value={form.customerName}
              onChange={e => setForm(prev => ({ ...prev, customerName: e.target.value }))}
              placeholder="Your full name"
            />
          </div>
          <div className="form-row" style={{ marginBottom: 14 }}>
            <div>
              <label htmlFor={`${uid}-3`}>Email Address</label>
              <input id={`${uid}-3`}
                className="input"
                type="email"
                required
                value={form.customerEmail}
                onChange={e => setForm(prev => ({ ...prev, customerEmail: e.target.value }))}
                placeholder="your@email.com"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-4`}>Phone Number</label>
              <input id={`${uid}-4`}
                className="input"
                type="tel"
                value={form.phone}
                onChange={e => setForm(prev => ({ ...prev, phone: e.target.value }))}
                placeholder="082 000 0000"
              />
            </div>
          </div>

          <div className="form-section-label">Delivery Address</div>
          <div style={{ marginBottom: 14 }}>
            <label htmlFor={`${uid}-5`}>Street Address</label>
            <input id={`${uid}-5`}
              className="input"
              required
              value={form.street}
              onChange={e => setForm(prev => ({ ...prev, street: e.target.value }))}
              placeholder="123 Main Road"
            />
          </div>
          <div className="form-row" style={{ marginBottom: 14 }}>
            <div>
              <label htmlFor={`${uid}-6`}>City / Suburb</label>
              <input id={`${uid}-6`}
                className="input"
                required
                value={form.city}
                onChange={e => setForm(prev => ({ ...prev, city: e.target.value }))}
                placeholder="Suburb or city"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-7`}>Province</label>
              <select id={`${uid}-7`}
                className="select"
                required
                value={form.province}
                onChange={e => setForm(prev => ({ ...prev, province: e.target.value }))}
              >
                <option value="">Select...</option>
                <option value="Gauteng">Gauteng</option>
                <option value="Western Cape">Western Cape</option>
                <option value="KwaZulu-Natal">KwaZulu-Natal</option>
                <option value="Eastern Cape">Eastern Cape</option>
                <option value="Limpopo">Limpopo</option>
                <option value="Mpumalanga">Mpumalanga</option>
                <option value="North West">North West</option>
                <option value="Free State">Free State</option>
                <option value="Northern Cape">Northern Cape</option>
              </select>
            </div>
          </div>
          <div style={{ marginBottom: 20 }}>
            <label htmlFor={`${uid}-8`}>Postal Code</label>
            <input id={`${uid}-8`}
              className="input"
              required
              value={form.postalCode}
              onChange={e => setForm(prev => ({ ...prev, postalCode: e.target.value }))}
              placeholder="2007"
              style={{ maxWidth: 160 }}
            />
          </div>

          {submitError && <div className="error-msg">{submitError}</div>}

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              onClick={() => setCheckoutOpen(false)}
              style={{
                flex: 1, padding: 14, borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'rgb(var(--c-veil) / 0.03)',
                color: 'var(--muted)',
                cursor: 'pointer',
                fontFamily: 'var(--font-display)',
                fontSize: 14, fontWeight: 700,
                minHeight: 48,
              }}
            >
              Back to Cart
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || readOnly}
              title={roTitle}
              style={{ flex: 2, justifyContent: 'center', fontSize: 14 }}
            >
              {submitting ? 'Placing Order...' : `Place Order — ${formatPrice(cartTotal)}`}
            </button>
          </div>
        </form>
      </DialogFrame>
    </div>
  )
}
