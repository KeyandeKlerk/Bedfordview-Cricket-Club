import ModuleGate from '@/components/ModuleGate'
import ShopView from '../shop/ShopView'

export const metadata = { title: 'Membership' }

// Gated here, not in a layout: /club/membership/order/[id] must keep working for orders placed before memberships were switched off.
export default function MembershipPage() {
  return <ModuleGate module="memberships"><ShopView section="membership" /></ModuleGate>
}
