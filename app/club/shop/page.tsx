import ModuleGate from '@/components/ModuleGate'
import ShopView from './ShopView'

export const metadata = { title: 'Shop' }

// Gated here, not in a layout: /club/shop/order/[id] must keep working for orders placed before the shop was switched off.
export default function ShopPage() {
  return <ModuleGate module="shop"><ShopView section="shop" /></ModuleGate>
}
