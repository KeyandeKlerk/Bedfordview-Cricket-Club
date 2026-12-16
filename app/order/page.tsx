'use client'
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { getOrderByToken, type OrderView } from '@/lib/db/commerce'
import { toDbError } from '@/lib/db/errors'
import OrderConfirmation from '@/components/shop/OrderConfirmation'
import ShopLink from '@/components/shop/ShopLink'
import PaymentProofCard from '@/components/shop/PaymentProofCard'

type State = { kind: 'loading' } | { kind: 'ok'; view: OrderView } | { kind: 'missing' } | { kind: 'error'; message: string }

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh' }}>
      <div className="container" style={{ textAlign: 'center', padding: '96px 16px' }}>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--text)', marginBottom: 10 }}>{title}</div>
        <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 24 }}>{body}</p>
        <ShopLink className="btn btn-primary">Back to the shop</ShopLink>
      </div>
    </div>
  )
}

function GuestOrder() {
  const token = useSearchParams().get('token')
  const [state, setState] = useState<State>({ kind: 'loading' })

  useEffect(() => {
    if (!token) return
    let cancelled = false
    // Browser client on purpose: the RPC's rate limit keys on the caller's own IP.
    getOrderByToken(createBrowserDb(), token)
      .then((view) => { if (!cancelled) setState(view ? { kind: 'ok', view } : { kind: 'missing' }) })
      .catch((e) => { if (!cancelled) setState({ kind: 'error', message: toDbError(e).message }) })
    return () => { cancelled = true }
  }, [token])

  if (!token || state.kind === 'missing') return <Notice title="We couldn't find that order" body="Check the link you were given, or contact the club if you need help." />
  if (state.kind === 'loading') return <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh' }} aria-busy="true" />
  if (state.kind === 'error') return <Notice title="We couldn't load your order" body={state.message} />

  const { order, items, bank, currency } = state.view
  return (
    <OrderConfirmation
      variant="shop"
      reference={order.reference}
      status={order.status}
      customerName={order.customer_name}
      items={items.map((i) => ({ name: i.name, size: i.size, qty: i.qty, unitCents: i.unit_price_cents }))}
      totalCents={order.amount_total_cents}
      shippingAddress={order.shipping_address}
      bank={{ name: bank.name, accountName: bank.account_name, accountNumber: bank.account_number, branchCode: bank.branch_code }}
      currency={currency}
      proofSlot={<PaymentProofCard orderId={order.id} token={token} status={order.status} uploadedAt={order.proof_uploaded_at} />}
    />
  )
}

export default function GuestOrderPage() {
  return (
    <Suspense fallback={<div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh' }} aria-busy="true" />}>
      <GuestOrder />
    </Suspense>
  )
}
