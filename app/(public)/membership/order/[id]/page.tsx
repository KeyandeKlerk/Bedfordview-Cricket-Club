import { notFound } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import { getMyOrder } from '@/lib/db/commerce'
import { getClubSettings } from '@/lib/db/club'
import { isDbError } from '@/lib/db/errors'
import OrderConfirmation from '@/components/shop/OrderConfirmation'
import PaymentProofCard from '@/components/shop/PaymentProofCard'

export default async function MembershipOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const db = await createServerDb()

  // RLS scopes this to the buyer's own orders (and shop/admin staff); anything else is NOT_FOUND.
  let order
  try {
    order = await getMyOrder(db, id)
  } catch (e) {
    // A malformed id surfaces as INVALID_INPUT (22P02); treat it like an unknown order.
    if (isDbError(e, 'NOT_FOUND') || isDbError(e, 'INVALID_INPUT')) return notFound()
    throw e
  }
  const settings = await getClubSettings(db, { withBank: true })

  return (
    <OrderConfirmation
      variant="membership"
      reference={order.reference}
      status={order.status}
      customerName={order.customer_name}
      items={order.items.map((i) => ({ name: i.product?.name ?? 'Item', size: i.size, qty: i.qty, unitCents: i.unit_price_cents }))}
      totalCents={order.amount_total_cents}
      shippingAddress={order.shipping_address}
      bank={{ name: settings.bank_name, accountName: settings.bank_account_name, accountNumber: settings.bank_account_number, branchCode: settings.bank_branch_code }}
      currency={settings.currency}
      proofSlot={<PaymentProofCard orderId={order.id} status={order.status} uploadedAt={order.proof_uploaded_at} proofPath={order.proof_path} />}
    />
  )
}
