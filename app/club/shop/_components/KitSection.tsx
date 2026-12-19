import { productImageUrl } from '@/lib/db/commerce'
import { ProductCardSkeleton } from './ProductCardSkeleton'
import { CartPanel } from './CartPanel'
import type { ShopState } from '../_lib/useShop'
import { useWords } from '@/components/layout/SessionProvider'
import Icon from '@/components/ui/Icon'

export function KitSection({ shop }: { shop: ShopState }) {
  const w = useWords()
  const { db, club, formatPrice, loading, cart, selectedSizes, setCheckoutOpen, kitProducts, selectSize, addToCart, removeFromCart, updateQty, cartTotal, cartCount } = shop
  return (
    <div className="kit-section">
    <div className="container">
      <h2 className="section-title">Playing kit</h2>
      <p className="section-sub">Official {club.shortName} playing kit and {w.org} wear.</p>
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
              <div style={{ gridColumn: '1/-1', padding: '32px 0', color: 'var(--muted)', fontSize: 15 }}>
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
                      <img src={productImageUrl(db, product.image_path) ?? ''} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <Icon name="camera" size={40} />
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
                              aria-pressed={selectedSize === s}
                              className={`size-pill${selectedSize === s ? ' selected' : ''}`}
                              onClick={() => selectSize(product.id, s)}
                              type="button"
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                        {!canAdd && (
                          <div className="size-hint">Choose a size first</div>
                        )}
                      </>
                    )}
                    <button
                      className="add-to-cart-btn"
                      disabled={!canAdd}
                      onClick={() => addToCart(product)}
                      type="button"
                    >
                      Add to cart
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
        <div className="cart-mobile-count">{cartCount} item{cartCount !== 1 ? 's' : ''}</div>
        <div className="cart-mobile-total">{formatPrice(cartTotal)}</div>
      </div>
      <button
        className="btn btn-primary"
        disabled={cart.length === 0}
        onClick={() => setCheckoutOpen(true)}
      >
        Checkout
      </button>
    </div>
    </div>
  )
}
