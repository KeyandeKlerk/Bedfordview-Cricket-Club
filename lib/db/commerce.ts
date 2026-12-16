import type { Database } from '@/lib/database.types'
import { DbError, toDbError, unwrap } from './errors'
import { allPages, firstRow, pageRange, type PageOpts } from './paging'
import type { Db } from './types'

type Tables = Database['public']['Tables']
export type Product = Tables['products']['Row']
/** Orders expose every column except `guest_token_hash` (column-level grant). */
export type Order = Omit<Tables['orders']['Row'], 'guest_token_hash'>
/** Mirrors the check constraint on orders.status (the generated type is only `string`). */
export type OrderStatus = 'pending_payment' | 'paid' | 'fulfilled' | 'cancelled' | 'refunded'
export type OrderItem = Tables['order_items']['Row']
export type OrderWithItems = Order & { items: (OrderItem & { product: { name: string } | null })[] }
export type Membership = Tables['memberships']['Row']

export type ProductInput = Pick<Tables['products']['Insert'],
  'name' | 'description' | 'category' | 'membership_tier' | 'price_cents' | 'sizes' | 'image_path' | 'is_active'> & { id?: string }
export type OrderLine = { product_id: string; size?: string | null; qty: number }
export type OrderCustomer = { name: string; email: string; phone?: string; shipping_address?: string }
export type CreatedOrder = { orderId: string; reference: string; guestAccessToken: string | null }

/** Shape returned by `get_order_by_token` (guest order confirmation page). */
export type OrderView = {
  order: Pick<Order, 'id' | 'reference' | 'status' | 'customer_name' | 'customer_email' | 'shipping_address' | 'amount_total_cents' |
    'payment_ref' | 'created_at' | 'paid_at' | 'payment_date' | 'proof_uploaded_at' | 'fulfilled_at' | 'cancelled_at' | 'refunded_at'>
  items: { product_id: string; name: string; size: string | null; qty: number; unit_price_cents: number }[]
  bank: { name: string | null; account_name: string | null; account_number: string | null; branch_code: string | null }
  currency: string
}

export type OrderCsvRow = {
  reference: string; created: string; status: string; customer: string; email: string; phone: string
  shipping_address: string; total: string; payment_ref: string; items: string
  payment_method: string; payment_date: string; amount_received: string; payment_note: string; proof_uploaded: string
}

export type PaymentMethod = 'eft' | 'cash' | 'card' | 'other'
export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'eft', label: 'EFT' }, { value: 'cash', label: 'Cash' }, { value: 'card', label: 'Card' }, { value: 'other', label: 'Other' },
]
/** What the shop records when marking an order paid (everything defaults on the server: EFT, the order total, today). */
export type PaymentDetails = { method?: PaymentMethod; amountCents?: number; paidOn?: string; overrideNote?: string }

/** Proof-of-payment files: PDF, JPEG or PNG, at most 5 MB (the bucket enforces the same). */
export const PROOF_MAX_BYTES = 5 * 1024 * 1024
export const PROOF_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const
const PROOF_BUCKET = 'payment-proofs'

const PRODUCT_COLUMNS = 'id, name, description, category, membership_tier, price_cents, sizes, image_path, is_active, created_at, updated_at'
const ORDER_COLUMNS =
  'id, reference, user_id, player_id, customer_name, customer_email, customer_phone, shipping_address, status, ' +
  'amount_total_cents, payment_ref, status_note, paid_at, fulfilled_at, cancelled_at, refunded_at, created_at, ' +
  'payment_method, payment_amount_cents, payment_date, payment_note, proof_path, proof_content_type, proof_uploaded_at'
const ORDER_WITH_ITEMS = `${ORDER_COLUMNS}, items:order_items(id, order_id, product_id, size, qty, unit_price_cents, product:products(name))`
const CSV_PAGE = 500

// ── products ────────────────────────────────────────────────────────────────

/** Active products (what anon sees; RLS also hides inactive ones from non-staff). */
export async function listProducts(db: Db): Promise<Product[]> {
  return allPages(async (page) => {
    const [a, b] = pageRange({ page })
    return unwrap(await db.from('products').select(PRODUCT_COLUMNS).eq('is_active', true).order('category').order('name').order('id').range(a, b)) as unknown as Product[]
  })
}

export async function listProductsAdmin(db: Db, opts?: PageOpts): Promise<Product[]> {
  const [a, b] = pageRange(opts)
  return unwrap(await db.from('products').select(PRODUCT_COLUMNS).order('category').order('name').order('id').range(a, b)) as unknown as Product[]
}

export async function upsertProduct(db: Db, input: ProductInput): Promise<Product> {
  const { id, ...fields } = input
  if (id) {
    return firstRow(unwrap(await db.from('products').update(fields).eq('id', id).select(PRODUCT_COLUMNS))) as unknown as Product
  }
  return unwrap(await db.from('products').insert(fields).select(PRODUCT_COLUMNS).single()) as unknown as Product
}

export async function deleteProduct(db: Db, id: string): Promise<void> {
  firstRow(unwrap(await db.from('products').delete().eq('id', id).select('id')), 'FORBIDDEN')
}

// ── orders (customer) ───────────────────────────────────────────────────────

/** Guests get a `guestAccessToken` (shown once); signed-in buyers get `null` and read the order via RLS. */
export async function createOrder(db: Db, items: OrderLine[], customer: OrderCustomer, playerId?: string): Promise<CreatedOrder> {
  const r = unwrap(await db.rpc('create_order', {
    items: items.map((i) => ({ product_id: i.product_id, size: i.size ?? null, qty: i.qty })),
    customer,
    ...(playerId ? { player_id: playerId } : {}),
  })) as { order_id: string; reference: string; guest_access_token: string | null }
  return { orderId: r.order_id, reference: r.reference, guestAccessToken: r.guest_access_token ?? null }
}

/** `null` for an unknown/malformed token (the RPC never raises for those). */
export async function getOrderByToken(db: Db, token: string): Promise<OrderView | null> {
  return (unwrap(await db.rpc('get_order_by_token', { token })) as OrderView | null) ?? null
}

export async function getMyOrder(db: Db, id: string): Promise<OrderWithItems> {
  const row = unwrap(await db.from('orders').select(ORDER_WITH_ITEMS).eq('id', id).maybeSingle())
  if (!row) throw new DbError('NOT_FOUND')
  return row as unknown as OrderWithItems
}

/** Orders the member placed, plus orders for `playerIds` (own player + dependants; RLS grants guardians read access to those). */
export async function listMyOrders(db: Db, opts?: PageOpts & { playerIds?: string[] }): Promise<Order[]> {
  const { data: { user }, error } = await db.auth.getUser()
  if (error || !user) throw toDbError(error ?? new DbError('NOT_AUTHENTICATED'))
  const [a, b] = pageRange(opts)
  const ids = (opts?.playerIds ?? []).filter((id) => /^[0-9a-f-]{36}$/i.test(id))
  const q = db.from('orders').select(ORDER_COLUMNS)
  const scoped = ids.length ? q.or(`user_id.eq.${user.id},player_id.in.(${ids.join(',')})`) : q.eq('user_id', user.id)
  return unwrap(await scoped.order('created_at', { ascending: false }).order('id').range(a, b)) as unknown as Order[]
}

// ── orders (shop) ───────────────────────────────────────────────────────────

/** Shop/admin: every order (RLS returns nothing for other callers). */
export async function listOrdersAdmin(db: Db, opts?: PageOpts & { status?: OrderStatus }): Promise<Order[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('orders').select(ORDER_COLUMNS)
  if (opts?.status) q = q.eq('status', opts.status)
  return unwrap(await q.order('created_at', { ascending: false }).order('id').range(a, b)) as unknown as Order[]
}

/** Shop/admin: whether any order is still to be paid or handed over (false for callers RLS shows no orders). */
export async function hasOpenOrders(db: Db): Promise<boolean> {
  return unwrap(await db.from('orders').select('id').in('status', ['pending_payment', 'paid']).limit(1)).length > 0
}

export type AdminOrder = Order & { items: (OrderItem & { product: { name: string; category: string } | null })[] }
const ORDER_ADMIN_SELECT = `${ORDER_COLUMNS}, items:order_items(id, order_id, product_id, size, qty, unit_price_cents, product:products(name, category))`

/** Shop/admin: orders with their lines (and product name/category), newest first. */
export async function listOrdersAdminWithItems(db: Db, opts?: PageOpts & { status?: OrderStatus }): Promise<AdminOrder[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('orders').select(ORDER_ADMIN_SELECT)
  if (opts?.status) q = q.eq('status', opts.status)
  return unwrap(await q.order('created_at', { ascending: false }).order('id').range(a, b)) as unknown as AdminOrder[]
}

/** Shop/admin. `details` defaults to an EFT payment of the full total today; a different amount needs `overrideNote` (AMOUNT_MISMATCH). */
export async function markOrderPaid(db: Db, id: string, paymentRef: string, details: PaymentDetails = {}): Promise<void> {
  unwrap(await db.rpc('mark_order_paid', {
    order_id: id,
    payment_ref: paymentRef,
    ...(details.method ? { payment_method: details.method } : {}),
    ...(details.amountCents !== undefined ? { amount_cents: details.amountCents } : {}),
    ...(details.paidOn ? { paid_on: details.paidOn } : {}),
    ...(details.overrideNote ? { override_note: details.overrideNote } : {}),
  }))
}

// ── proof of payment ────────────────────────────────────────────────────────

/** Error text for a file that cannot be uploaded as proof, or null when it is acceptable. */
export function validateProofFile(file: { type: string; size: number }): string | null {
  if (!(PROOF_TYPES as readonly string[]).includes(file.type)) return 'Choose a PDF, JPEG or PNG file.'
  if (file.size < 1) return 'That file is empty.'
  if (file.size > PROOF_MAX_BYTES) return 'The file is too large (5 MB at most).'
  return null
}

/**
 * Uploads proof of payment for an order awaiting payment and records it on the order (replacing an earlier file).
 * Signed-in buyers pass `orderId`; guests pass `orderId` and their order `token`. Use the browser client so the
 * rate limit keys on the visitor. Steps: an RPC authorises and issues a one-use upload ticket, the file goes to the
 * private bucket (only a ticketed path is writable), a second RPC attaches it and notifies staff.
 */
export async function uploadPaymentProof(db: Db, args: { orderId: string; token?: string | null; file: File }): Promise<{ uploadedAt: string; path: string }> {
  const invalid = validateProofFile(args.file)
  if (invalid) throw new DbError('INVALID_INPUT', invalid)
  const token = args.token ?? null
  const ticket = unwrap(await db.rpc('request_payment_proof_upload', {
    order_id: args.orderId, token: token as string, content_type: args.file.type, size_bytes: args.file.size,
  })) as { path: string }
  const up = await db.storage.from(PROOF_BUCKET).upload(ticket.path, args.file, { contentType: args.file.type, upsert: false })
  if (up.error) throw toDbError(up.error)
  const done = unwrap(await db.rpc('attach_payment_proof', { order_id: args.orderId, token: token as string, file_path: ticket.path })) as
    { previous_path: string | null; uploaded_at: string }
  // A replaced file is now retired: the only kind of object the bucket lets a buyer delete. Best effort.
  if (done.previous_path) await db.storage.from(PROOF_BUCKET).remove([done.previous_path]).catch(() => undefined)
  return { uploadedAt: done.uploaded_at, path: ticket.path }
}

/** A short-lived link to a proof file the caller can read (the buyer of the order, or shop/admin). */
export async function getProofUrl(db: Db, path: string): Promise<string> {
  const { data, error } = await db.storage.from(PROOF_BUCKET).createSignedUrl(path, 300)
  if (error || !data) throw toDbError(error ?? new DbError('NOT_FOUND'))
  return data.signedUrl
}

export async function fulfilOrder(db: Db, id: string): Promise<void> {
  unwrap(await db.rpc('fulfil_order', { order_id: id }))
}

export async function cancelOrder(db: Db, id: string, reason: string): Promise<void> {
  unwrap(await db.rpc('cancel_order', { order_id: id, reason }))
}

export async function refundOrder(db: Db, id: string, reason: string): Promise<void> {
  unwrap(await db.rpc('refund_order', { order_id: id, reason }))
}

export async function listMemberships(db: Db, opts?: PageOpts & { playerId?: string }): Promise<Membership[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('memberships').select('*')
  if (opts?.playerId) q = q.eq('player_id', opts.playerId)
  return unwrap(await q.order('created_at', { ascending: false }).order('id').range(a, b))
}

/** True for a real calendar date written YYYY-MM-DD (rejects 2026-02-31, 2026-13-45). */
export function isValidIsoDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00.000Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

/** Error text for an invalid export range, or null when both dates are real and from <= to. */
export function validateExportRange(from: string, to: string): string | null {
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) return 'from and to must be valid dates (YYYY-MM-DD).'
  if (from > to) return 'from must be on or before to.'
  return null
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/**
 * created_at bounds for an export range. A date-only `to` is an inclusive end of day (UTC), so it becomes an
 * exclusive bound at the next midnight; a full timestamp is used as an inclusive upper bound.
 */
export function orderRangeBounds(range: { from: string; to: string }): { from: string; to: string; toExclusive: boolean } {
  if (DATE_ONLY.test(range.to)) {
    const next = new Date(`${range.to}T00:00:00.000Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    return { from: range.from, to: next.toISOString(), toExclusive: true }
  }
  return { from: range.from, to: range.to, toExclusive: false }
}

/**
 * Flat rows for an orders export (`from`/`to` are ISO dates or timestamps on created_at; a date-only `to` includes that
 * whole day). With `basis: 'paid'` the dates are payment dates (YYYY-MM-DD, inclusive) and only paid orders match: the
 * reconciliation export. Pass cells through formatCsvRow.
 */
export async function ordersCsvRows(db: Db, range: { from: string; to: string; basis?: 'created' | 'paid' }): Promise<OrderCsvRow[]> {
  const b = orderRangeBounds(range)
  const out: OrderCsvRow[] = []
  for (let page = 0; ; page++) {
    const from = page * CSV_PAGE
    const rows = unwrap(
      await (range.basis === 'paid'
        ? db.from('orders').select(ORDER_WITH_ITEMS).gte('payment_date', range.from.slice(0, 10)).lte('payment_date', range.to.slice(0, 10))
            .order('payment_date').order('id').range(from, from + CSV_PAGE - 1)
        : (() => {
            const base = db.from('orders').select(ORDER_WITH_ITEMS).gte('created_at', b.from)
            return (b.toExclusive ? base.lt('created_at', b.to) : base.lte('created_at', b.to))
              .order('created_at').order('id').range(from, from + CSV_PAGE - 1)
          })()),
    ) as unknown as OrderWithItems[]
    for (const o of rows) {
      out.push({
        reference: o.reference,
        created: o.created_at,
        status: o.status,
        customer: o.customer_name,
        email: o.customer_email,
        phone: o.customer_phone ?? '',
        shipping_address: o.shipping_address ?? '',
        total: (o.amount_total_cents / 100).toFixed(2),
        payment_ref: o.payment_ref ?? '',
        items: o.items.map((i) => `${i.qty} x ${i.product?.name ?? 'item'}${i.size ? ` (${i.size})` : ''}`).join('; '),
        payment_method: o.payment_method ?? '',
        payment_date: o.payment_date ?? '',
        amount_received: o.payment_amount_cents === null ? '' : (o.payment_amount_cents / 100).toFixed(2),
        payment_note: o.payment_note ?? '',
        proof_uploaded: o.proof_uploaded_at ?? '',
      })
    }
    if (rows.length < CSV_PAGE) break
  }
  return out
}

/** Public URL for a product image (column holds a storage path in `product-images` or a full URL). */
export function productImageUrl(db: Db, imagePath: string | null): string | null {
  if (!imagePath) return null
  if (/^https?:\/\//i.test(imagePath)) return imagePath
  return db.storage.from('product-images').getPublicUrl(imagePath).data.publicUrl
}

// ── outstanding fees (shop/admin) ───────────────────────────────────────────

export type OutstandingStatus = 'unpaid' | 'none' | 'expired' | 'expiring'
/** A list_outstanding_fees row (the generated RPC types mark every column non-null; these may be null). */
export type OutstandingFee = {
  player_id: string; first_name: string; last_name: string; is_junior: boolean; status: OutstandingStatus
  tier: string | null; valid_until: string | null
  order_id: string | null; order_reference: string | null; amount_cents: number | null; order_created_at: string | null
}

/** Active players whose membership needs attention (unpaid order, none, expired, ending within 30 days). */
export async function listOutstandingFees(db: Db): Promise<OutstandingFee[]> {
  return unwrap(await db.rpc('list_outstanding_fees')) as OutstandingFee[]
}
