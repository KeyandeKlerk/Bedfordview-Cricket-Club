import ModuleGate from '@/components/ModuleGate'
import { SELLING } from '@/lib/modules'
import ShopView from './ShopView'

// Gated here, not in a layout: /shop/order/[id] must keep working for orders placed before the shop was switched off.
export default function ShopPage() {
  return <ModuleGate module={SELLING}><ShopView /></ModuleGate>
}
