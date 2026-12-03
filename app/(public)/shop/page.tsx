'use client'
import FeatureUnavailable from '@/components/FeatureUnavailable'
import { useShop } from './_lib/useShop'
import { ShopStyles } from './_components/ShopStyles'
import { MembershipSection } from './_components/MembershipSection'
import { KitSection } from './_components/KitSection'
import { CheckoutSheet } from './_components/CheckoutSheet'

export default function ShopPage() {
  const shop = useShop()
  const { shopOff, club, loadError } = shop

  if (shopOff) {
    return <FeatureUnavailable feature="shop" variant="page" />
  }

  return (
    <>
      <ShopStyles />

      <div className="shop-page">
        <div className="shop-hero">
          <div className="container" style={{ position: 'relative', zIndex: 1 }}>
            <div className="shop-hero-eyebrow">{club.name}</div>
            <div className="shop-hero-title">Club Shop</div>
            <p className="shop-hero-sub">
              Membership, playing kit &amp; more — order online, pay by EFT.
            </p>
          </div>
        </div>

        {loadError && (
          <div className="container" style={{ paddingTop: 24 }}>
            <div className="error-msg">{loadError}</div>
          </div>
        )}
        <MembershipSection shop={shop} />

        <KitSection shop={shop} />
      </div>{/* shop-page */}

      {/* Checkout sheet */}
      {shop.checkoutOpen && <CheckoutSheet shop={shop} />}
    </>
  )
}
