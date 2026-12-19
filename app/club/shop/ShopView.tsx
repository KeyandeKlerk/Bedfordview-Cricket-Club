'use client'
import { useModules, useWords } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { useShop } from './_lib/useShop'
import { ShopStyles } from './_components/ShopStyles'
import PageHeader from '@/components/ui/PageHeader'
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
  const { loadError } = shop
  const modules = useModules()
  const kitOn = section === 'shop' && moduleOn(modules, 'shop')
  const membershipsOn = section === 'membership' && moduleOn(modules, 'memberships')

  return (
    <>
      <ShopStyles />

      <div className="page shop-page">
        <div className="container">
          <PageHeader title={kitOn ? 'Shop' : 'Membership'} back={{ href: '/club', label: w.Org }}
            description={kitOn ? `${w.Org} kit and more. Order online and pay by EFT.` : `Join or renew online and pay by EFT.`} />
        </div>
        {loadError && (
          <div className="container">
            <div className="error-msg" role="alert">{loadError}</div>
          </div>
        )}
        {membershipsOn && <MembershipSection shop={shop} />}

        {membershipsOn && !shop.loading && !loadError && shop.membershipProducts.length === 0 && (
          <p className="container" style={{ padding: '32px 16px', color: 'var(--muted)', fontSize: 15 }}>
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
