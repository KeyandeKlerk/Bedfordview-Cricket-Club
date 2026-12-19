import { productImageUrl } from '@/lib/db/commerce'
import { ProductCardSkeleton } from './ProductCardSkeleton'
import { CartPanel } from './CartPanel'
import type { ShopState } from '../_lib/useShop'
import { useWords } from '@/components/layout/SessionProvider'

export function KitSection({ shop }: { shop: ShopState }) {
  const w = useWords()
  const { db, club, formatPrice, loading, cart, selectedSizes, setCheckoutOpen, kitProducts, selectSize, addToCart, removeFromCart, updateQty, cartTotal, cartCount } = shop
  return (
    <div className="kit-section">
    <div className="container">
      <div style={{ marginBottom: 24 }}>
        <div className="section-heading">{w.Org} Kit</div>
        <div className="section-title">Official Playing Kit</div>
        <p className="section-sub">Official {club.shortName} playing kit — order online, pay by EFT.</p>
      </div>
      <div className="shop-layout">
        {/* Products */}
        <div>
          <div className="product-grid">
            {loading ? (
              <>
                <ProductCardSkeleton />
                <ProductCardSkeleton />
                <ProductCardSkeleton />
              </>
            ) : kitProducts.length === 0 ? (
              <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '48px 24px', color: 'var(--muted)', fontSize: 14 }}>
                No kit products available right now. Check back soon.
              </div>
            ) : kitProducts.map(product => {
              const selectedSize = selectedSizes[product.id]
              const sizes = product.sizes ?? []
              const needsSize = sizes.length > 0
              const canAdd = !needsSize || !!selectedSize
              return (
                <div key={product.id} className="product-card">
                  <div className="product-image">
                    {product.image_path ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={productImageUrl(db, product.image_path) ?? ''} alt={product.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ fontSize: 56, opacity: 0.4 }}>👕</span>
                    )}
                  </div>
                  <div className="product-body">
                    <div className="product-name">{product.name}</div>
                    <div className="product-price">{formatPrice(product.price_cents)}</div>
                    {product.description && (
                      <div className="product-desc">{product.description}</div>
                    )}
                    {sizes.length > 0 && (
                      <>
                        <div className="size-pills">
                          {sizes.map(s => (
                            <button
                              key={s}
                              className={`size-pill${selectedSize === s ? ' selected' : ''}`}
                              onClick={() => selectSize(product.id, s)}
                              type="button"
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                        {!canAdd && (
                          <div className="size-hint">Select a size to add to cart</div>
                        )}
                      </>
                    )}
                    <button
                      className="add-to-cart-btn"
                      disabled={!canAdd}
                      onClick={() => addToCart(product)}
                      type="button"
                    >
                      Add to Cart
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Desktop cart sidebar */}
        <div className="cart-panel-desktop">
          <CartPanel
            cart={cart}
            cartCount={cartCount}
            cartTotal={cartTotal}
            formatPrice={formatPrice}
            onUpdateQty={updateQty}
            onRemove={removeFromCart}
            onCheckout={() => setCheckoutOpen(true)}
          />
        </div>
      </div>
    </div>

    {/* Mobile bottom bar */}
    <div className="cart-mobile-bar">
      <div style={{ flex: 1 }}>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 11, color: 'var(--muted)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 2 }}>
          {cartCount} item{cartCount !== 1 ? 's' : ''}
        </div>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, color: 'rgb(var(--c-blue-bright))' }}>
          {formatPrice(cartTotal)}
        </div>
      </div>
      <button
        className="btn btn-primary"
        disabled={cart.length === 0}
        onClick={() => setCheckoutOpen(true)}
      >
        Checkout →
      </button>
    </div>
    </div>
  )
}
