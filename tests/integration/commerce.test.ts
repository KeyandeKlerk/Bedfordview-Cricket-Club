import { describe, it, expect } from 'vitest'
import { anonDb, signInAs } from './helpers'
import { isDbError } from '@/lib/db/errors'
import { listSquad } from '@/lib/db/people'
import {
  listProducts, listProductsAdmin, upsertProduct, deleteProduct, createOrder, getOrderByToken, getMyOrder, hasOrders,
  listMyOrders, listOrdersAdmin, markOrderPaid, fulfilOrder, cancelOrder, refundOrder, listMemberships, ordersCsvRows,
} from '@/lib/db/commerce'
import { membershipStatus } from '@/lib/db/availability'

const customer = { name: 'Guest Buyer', email: 'guest@example.com', phone: '0821234567', shipping_address: '1 Main Rd' }

describe('commerce', () => {
  it('guest_order_by_token_roundtrip', async () => {
    const anon = anonDb()
    const products = await listProducts(anon)
    const kit = products.find((p) => p.category === 'kit')!
    expect(products.every((p) => p.is_active)).toBe(true)
    const res = await createOrder(anon, [{ product_id: kit.id, size: kit.sizes![0], qty: 2 }], customer)
    expect(res.guestAccessToken).toBeTruthy()
    expect(res.reference).toBeTruthy()
    const view = await getOrderByToken(anon, res.guestAccessToken!)
    expect(view?.order).toMatchObject({ id: res.orderId, reference: res.reference, status: 'pending_payment', amount_total_cents: kit.price_cents * 2 })
    expect(view?.items[0]).toMatchObject({ qty: 2, size: kit.sizes![0] })
    expect(view?.bank).toBeTruthy()
    // anon cannot read orders table
    await expect(listOrdersAdmin(anon, {})).rejects.toSatisfy((e) => isDbError(e))
  })

  it('wrong_token_returns_null', async () => {
    expect(await getOrderByToken(anonDb(), 'definitely-not-a-token')).toBeNull()
    expect(await getOrderByToken(anonDb(), '')).toBeNull()
  })

  it('member_membership_order_then_shop_marks_paid_activates', async () => {
    const player = await signInAs('player')
    const membership = (await listProducts(player)).find((p) => p.category === 'membership')!
    const [mine] = (await listSquad(player)).filter((p) => p.display_name?.startsWith('Pat'))
    // guests cannot buy memberships
    await expect(createOrder(anonDb(), [{ product_id: membership.id, qty: 1 }], customer, mine.id!))
      .rejects.toSatisfy((e) => isDbError(e, 'NOT_AUTHENTICATED'))
    const res = await createOrder(player, [{ product_id: membership.id, qty: 1 }], { name: 'Pat Player', email: 'player@local.test' }, mine.id!)
    expect(res.guestAccessToken).toBeNull()
    const mine1 = await getMyOrder(player, res.orderId)
    expect(mine1).toMatchObject({ status: 'pending_payment', reference: res.reference })
    expect(mine1.items[0].qty).toBe(1)
    expect((await listMyOrders(player)).find((o) => o.id === res.orderId)).toBeTruthy()
    expect((await listMemberships(player, { playerId: mine.id! })).find((m) => m.order_id === res.orderId)?.status).toBe('pending')

    await expect(markOrderPaid(player, res.orderId, 'EFT1')).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
    const shop = await signInAs('shop')
    expect((await listOrdersAdmin(shop, { status: 'pending_payment' })).find((o) => o.id === res.orderId)).toBeTruthy()
    await markOrderPaid(shop, res.orderId, 'EFT1')
    const active = (await listMemberships(player, { playerId: mine.id! })).find((m) => m.order_id === res.orderId)
    expect(active?.status).toBe('active')
    expect((await membershipStatus(player, [mine.id!]))[0]).toMatchObject({ is_member: true, tier: 'senior' })
    await fulfilOrder(shop, res.orderId)
    expect((await getMyOrder(player, res.orderId)).status).toBe('fulfilled')
    await expect(refundOrder(shop, res.orderId, 'nope')).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
    await refundOrder(await signInAs('admin'), res.orderId, 'test refund')
    expect((await getMyOrder(player, res.orderId)).status).toBe('refunded')
  })

  it('delivered_orders_still_count_as_orders_to_manage', async () => {
    // A delivered order can be refunded, so the Orders link must stay when nothing else is open.
    const shop = await signInAs('shop')
    const kit = (await listProducts(anonDb())).find((p) => p.category === 'kit')!
    await createOrder(anonDb(), [{ product_id: kit.id, size: kit.sizes?.[0], qty: 1 }], { name: 'Delivered Order', email: 'delivered@example.com' })
    for (const o of await listOrdersAdmin(shop, { status: 'pending_payment' })) await markOrderPaid(shop, o.id, 'EFT')
    for (const o of await listOrdersAdmin(shop, { status: 'paid' })) await fulfilOrder(shop, o.id)
    expect(await hasOrders(shop)).toBe(true)
    expect(await hasOrders(await signInAs('coach'))).toBe(false)
  })

  it('cancel_pending_order', async () => {
    const anon = anonDb()
    const kit = (await listProducts(anon)).find((p) => p.category === 'kit')!
    const res = await createOrder(anon, [{ product_id: kit.id, size: kit.sizes![0], qty: 1 }], customer)
    const shop = await signInAs('shop')
    await cancelOrder(shop, res.orderId, 'customer asked')
    expect((await getOrderByToken(anon, res.guestAccessToken!))?.order.status).toBe('cancelled')
  })

  it('products_admin_crud', async () => {
    const shop = await signInAs('shop')
    const p = await upsertProduct(shop, { name: `T5 Cap ${Date.now()}`, category: 'kit', price_cents: 9900, sizes: ['M'], is_active: false })
    expect((await listProducts(anonDb())).find((x) => x.id === p.id)).toBeUndefined()
    expect((await listProductsAdmin(shop)).find((x) => x.id === p.id)).toBeTruthy()
    const up = await upsertProduct(shop, { id: p.id, name: p.name, category: 'kit', price_cents: 10900, sizes: ['M'], is_active: true })
    expect(up.price_cents).toBe(10900)
    expect((await listProducts(anonDb())).find((x) => x.id === p.id)).toBeTruthy()
    await expect(deleteProduct(shop, p.id)).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
    await deleteProduct(await signInAs('admin'), p.id)
    expect((await listProductsAdmin(shop)).find((x) => x.id === p.id)).toBeUndefined()
  })

  it('orders_csv_rows_for_shop', async () => {
    // Create this test's own order so it does not depend on what earlier tests left behind.
    const anon = anonDb()
    const kit = (await listProducts(anon)).find((p) => p.category === 'kit')!
    const res = await createOrder(anon, [{ product_id: kit.id, size: kit.sizes![0], qty: 1 }], customer)
    const shop = await signInAs('shop')
    const rows = await ordersCsvRows(shop, { from: '2020-01-01', to: '2999-01-01' })
    const mine = rows.find((r) => r.reference === res.reference)
    expect(mine).toBeTruthy()
    expect(Object.keys(mine!)).toEqual(expect.arrayContaining(['reference', 'status', 'total', 'items']))
    expect(mine!.total).toBe((kit.price_cents / 100).toFixed(2))
  })

  it('orders_csv_to_date_is_inclusive_end_of_day', async () => {
    const shop = await signInAs('shop')
    const today = new Date().toISOString().slice(0, 10)
    const all = await ordersCsvRows(shop, { from: '2020-01-01', to: '2999-01-01' })
    const sameDay = await ordersCsvRows(shop, { from: '2020-01-01', to: today })
    // Every order created up to (and during) `today` is included; nothing is cut at 00:00.
    expect(sameDay.length).toBe(all.filter((r) => r.created.slice(0, 10) <= today).length)
    const justToday = await ordersCsvRows(shop, { from: today, to: today })
    expect(justToday.every((r) => r.created.slice(0, 10) === today)).toBe(true)
  })

  it('scorer_cannot_list_orders', async () => {
    const scorer = await signInAs('scorer')
    expect(await listOrdersAdmin(scorer, {})).toEqual([])
    expect(await listMyOrders(scorer)).toEqual([])
    const coach = await signInAs('coach')
    expect(await listOrdersAdmin(coach, {})).toEqual([])
    expect(await listMemberships(scorer)).toEqual([])
  })
})
