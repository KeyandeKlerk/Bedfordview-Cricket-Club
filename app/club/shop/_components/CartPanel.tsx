import type { CartItem } from '@/lib/shop'

export function CartPanel({
  cart, cartCount, cartTotal, formatPrice, onUpdateQty, onRemove, onCheckout,
}: {
  formatPrice: (cents: number) => string
  cart: CartItem[]
  cartCount: number
  cartTotal: number
  onUpdateQty: (pid: string, size: string, qty: number) => void
  onRemove: (pid: string, size: string) => void
  onCheckout: () => void
}) {
  return (
    <section className="cart-panel" aria-label="Your cart">
      <div className="cart-head">
        <span className="cart-title">Your cart</span>
        {cartCount > 0 && (
          <span className="cart-count-badge">{cartCount}</span>
        )}
      </div>

      {cart.length === 0 ? (
        <div className="cart-empty">
          Your cart is empty.
        </div>
      ) : (
        <div className="cart-body">
          {cart.map(item => (
            <div key={`${item.productId}-${item.size}`} className="cart-item">
              <div className="cart-item-info">
                <div className="cart-item-name">{item.name}</div>
                {item.size && <div className="cart-item-size">Size: {item.size}</div>}
              </div>
              <div className="qty-control">
                <button className="qty-btn" aria-label={`One fewer ${item.name}`} onClick={() => onUpdateQty(item.productId, item.size, item.qty - 1)}>−</button>
                <span className="qty-num">{item.qty}</span>
                <button className="qty-btn" aria-label={`One more ${item.name}`} onClick={() => onUpdateQty(item.productId, item.size, item.qty + 1)}>+</button>
              </div>
              <span className="cart-item-price">{formatPrice(item.unitCents * item.qty)}</span>
            </div>
          ))}
        </div>
      )}

      {cart.length > 0 && (
        <>
          <div className="cart-total-row">
            <span className="cart-total-label">Total</span>
            <span className="cart-total-value">{formatPrice(cartTotal)}</span>
          </div>
          <div className="cart-cta">
            <button className="btn btn-primary" onClick={onCheckout}>Checkout</button>
            <p className="cart-note">Pay by EFT. We confirm the order once the payment clears.</p>
          </div>
        </>
      )}
    </section>
  )
}
