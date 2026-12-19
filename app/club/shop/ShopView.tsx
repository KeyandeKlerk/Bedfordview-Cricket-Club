'use client'
import { useModules, useWords } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { useShop } from './_lib/useShop'
import { ShopStyles } from './_components/ShopStyles'
import { MembershipSection } from './_components/MembershipSection'
import { KitSection } from './_components/KitSection'
import { CheckoutSheet } from './_components/CheckoutSheet'

/**
 * One of the two selling pages (redesign §5.7: membership is its own page, not a part of the shop): memberships on
 * /club/membership, kit on /club/shop. Both share the cart and checkout.
 */
export default function ShopView({ section }: { section: 'membership' | 'shop' }) {
  const w = useWords()
  const shop = useShop()
  const { club, loadError } = shop
  const modules = useModules()
  const kitOn = section === 'shop' && moduleOn(modules, 'shop')
  const membershipsOn = section === 'membership' && moduleOn(modules, 'memberships')

  return (
    <>
      <ShopStyles />

      <div className="shop-page">
        <div className="shop-hero">
          <div className="container" style={{ position: 'relative', zIndex: 1 }}>
            <div className="shop-hero-eyebrow">{club.name}</div>
            <h1 className="shop-hero-title">{kitOn ? `${w.Org} Shop` : 'Membership'}</h1>
            <p className="shop-hero-sub">
              {!kitOn ? 'Join or renew online, pay by EFT.' : 'Playing kit & more — order online, pay by EFT.'}
            </p>
          </div>
        </div>

        {loadError && (
          <div className="container" style={{ paddingTop: 24 }}>
            <div className="error-msg">{loadError}</div>
          </div>
        )}
        {membershipsOn && <MembershipSection shop={shop} />}

        {membershipsOn && !shop.loading && !loadError && shop.membershipProducts.length === 0 && (
          <p className="container" style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 14 }}>
            No memberships are on sale right now. Please contact us.
          </p>
        )}

        {kitOn && <KitSection shop={shop} />}
      </div>{/* shop-page */}

      {/* Checkout sheet */}
      {shop.checkoutOpen && <CheckoutSheet shop={shop} />}
    </>
  )
}
