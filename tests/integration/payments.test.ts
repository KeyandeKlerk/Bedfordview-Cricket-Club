import { describe, it, expect } from 'vitest'
import { anonDbWithHeaders, serviceDb, signInAs } from './helpers'
import { isDbError } from '@/lib/db/errors'
import { listSquad } from '@/lib/db/people'
import {
  createOrder, getMyOrder, getOrderByToken, getProofUrl, listOrdersAdmin, listProducts, markOrderPaid, ordersCsvRows,
  uploadPaymentProof, validateProofFile,
} from '@/lib/db/commerce'

const customer = { name: 'Proof Buyer', email: 'proof@example.com' }
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
const png = (name = 'proof.png') => new File([PNG], name, { type: 'image/png' })
const ip = () => anonDbWithHeaders({ 'x-client-ip': `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` })

async function guestOrder() {
  const anon = ip()
  const kit = (await listProducts(anon)).find((p) => p.category === 'kit')!
  const res = await createOrder(anon, [{ product_id: kit.id, size: kit.sizes![0], qty: 1 }], customer)
  return { anon, res, kit }
}

describe('payment proof', () => {
  it('guest_uploads_by_token_and_only_staff_read_it', async () => {
    const { anon, res } = await guestOrder()
    const token = res.guestAccessToken!
    const other = await guestOrder()

    // The token is the authority: another guest's token (or none) cannot upload to this order.
    await expect(uploadPaymentProof(ip(), { orderId: res.orderId, token: other.res.guestAccessToken!, file: png() })).rejects.toSatisfy((e) => isDbError(e, 'NOT_FOUND'))
    await expect(uploadPaymentProof(ip(), { orderId: res.orderId, file: png() })).rejects.toSatisfy((e) => isDbError(e, 'NOT_FOUND'))
    // Type and size are checked before anything is sent.
    await expect(uploadPaymentProof(anon, { orderId: res.orderId, token, file: new File(['x'], 'a.txt', { type: 'text/plain' }) })).rejects.toSatisfy((e) => isDbError(e, 'INVALID_INPUT'))
    expect(validateProofFile({ type: 'application/pdf', size: 5 * 1024 * 1024 + 1 })).toMatch(/too large/)

    // Writing straight to the bucket without a ticket is refused.
    const direct = await ip().storage.from('payment-proofs').upload(`${res.orderId}/sneaky.png`, png(), { contentType: 'image/png' })
    expect(direct.error).toBeTruthy()

    const first = await uploadPaymentProof(anon, { orderId: res.orderId, token, file: png() })
    const view = await getOrderByToken(anon, token)
    expect(view?.order.proof_uploaded_at).toBeTruthy()

    const shop = await signInAs('shop')
    const row = (await listOrdersAdmin(shop, { status: 'pending_payment' })).find((o) => o.id === res.orderId)!
    expect(row.proof_path).toBe(first.path)
    expect(row.proof_content_type).toBe('image/png')
    const url = await getProofUrl(shop, row.proof_path!)
    const fetched = await fetch(url)
    expect(fetched.status).toBe(200)
    expect(fetched.headers.get('content-type')).toContain('image/png')
    expect(new Uint8Array(await fetched.arrayBuffer())).toEqual(PNG)

    // Nobody else can sign a link: an anonymous client, another member.
    await expect(getProofUrl(anon, row.proof_path!)).rejects.toBeTruthy()
    await expect(getProofUrl(await signInAs('player'), row.proof_path!)).rejects.toBeTruthy()
    await expect(getProofUrl(await signInAs('coach'), row.proof_path!)).rejects.toBeTruthy()

    // Replace: the new file is on the order and the old one is removed from the bucket.
    const second = await uploadPaymentProof(anon, { orderId: res.orderId, token, file: new File([PNG], 'again.png', { type: 'image/png' }) })
    expect(second.path).not.toBe(first.path)
    expect((await listOrdersAdmin(shop, { status: 'pending_payment' })).find((o) => o.id === res.orderId)?.proof_path).toBe(second.path)
    const gone = await serviceDb().storage.from('payment-proofs').download(first.path)
    expect(gone.error).toBeTruthy()

    // Shop is notified (in-app) and can mark it paid with details; guests cannot upload any more once paid.
    const notes = await shop.from('notifications').select('type, data').eq('type', 'order_proof').order('created_at', { ascending: false }).limit(5)
    expect(notes.data?.some((n) => (n.data as { order_id?: string }).order_id === res.orderId)).toBe(true)
    await markOrderPaid(shop, res.orderId, 'EFT-PROOF', { method: 'eft' })
    await expect(uploadPaymentProof(anon, { orderId: res.orderId, token, file: png() })).rejects.toSatisfy((e) => isDbError(e, 'INVALID_TRANSITION'))
  })

  it('member_uploads_and_views_own_proof', async () => {
    const player = await signInAs('player')
    const kit = (await listProducts(player)).find((p) => p.category === 'kit')!
    const res = await createOrder(player, [{ product_id: kit.id, size: kit.sizes![0], qty: 1 }], { name: 'Pat Player', email: 'player@local.test' })
    const up = await uploadPaymentProof(player, { orderId: res.orderId, file: new File([PNG], 'p.jpg', { type: 'image/png' }) })
    const mine = await getMyOrder(player, res.orderId)
    expect(mine.proof_path).toBe(up.path)
    const ok = await fetch(await getProofUrl(player, mine.proof_path!))
    expect(ok.status).toBe(200)
    // The guardian persona has no link to this order.
    await expect(getProofUrl(await signInAs('guardian'), mine.proof_path!)).rejects.toBeTruthy()
    await expect(uploadPaymentProof(await signInAs('guardian'), { orderId: res.orderId, file: png() })).rejects.toSatisfy((e) => isDbError(e, 'NOT_FOUND'))
    void (await listSquad(player))
  })
})

describe('payment details', () => {
  it('mark_paid_records_details_and_flags_mismatch', async () => {
    const { anon, res, kit } = await guestOrder()
    const shop = await signInAs('shop')
    await expect(markOrderPaid(shop, res.orderId, 'X', { amountCents: kit.price_cents - 500 })).rejects.toSatisfy((e) => isDbError(e, 'AMOUNT_MISMATCH'))
    await markOrderPaid(shop, res.orderId, 'BANK-77', { method: 'cash', amountCents: kit.price_cents - 500, overrideNote: 'discount agreed' })
    const row = (await listOrdersAdmin(shop, { status: 'paid' })).find((o) => o.id === res.orderId)!
    expect(row).toMatchObject({ payment_method: 'cash', payment_amount_cents: kit.price_cents - 500, payment_ref: 'BANK-77', payment_note: 'discount agreed' })
    expect(row.payment_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect((await getOrderByToken(anon, res.guestAccessToken!))?.order.payment_date).toBe(row.payment_date)

    const rows = await ordersCsvRows(shop, { from: row.payment_date!, to: row.payment_date!, basis: 'paid' })
    const csv = rows.find((r) => r.reference === res.reference)!
    expect(csv).toMatchObject({ payment_method: 'cash', amount_received: ((kit.price_cents - 500) / 100).toFixed(2), payment_note: 'discount agreed', payment_date: row.payment_date })
    expect(rows.every((r) => r.payment_date === row.payment_date)).toBe(true)
  })
})
