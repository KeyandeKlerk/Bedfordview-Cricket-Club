import type { AdminOrder as Order } from '@/lib/db/commerce'

export type OrderAction = 'pay' | 'fulfil' | 'cancel' | 'refund'

export const STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Pending payment',
  paid: 'Paid',
  fulfilled: 'Fulfilled',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
}

export const STATUS_CLASS: Record<string, string> = {
  pending_payment: 'badge-gold',
  paid: 'badge-blue',
  fulfilled: 'badge-blue',
  cancelled: 'badge-muted',
  refunded: 'badge-muted',
}

export const PAGE_LIMIT = 10   // list pages of 100 orders pulled into the admin view
export const ROWS_PER_PAGE = 20

export function formatPrice(cents: number) {
  return `R ${(cents / 100).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function orderType(o: Order): 'kit' | 'membership' {
  return o.items.some(i => i.product?.category === 'membership') ? 'membership' : 'kit'
}

export function itemsText(o: Order): string {
  return o.items.map(li => `${li.product?.name || 'Item'}${li.size ? ` (${li.size})` : ''} ×${li.qty}`).join(', ')
}

/** "1 200,50", "R1200" or "1200.5" → 120050 / 120000 / 120050 cents; null for anything that is not a plain non-negative amount. */
export function parseRandsToCents(text: string): number | null {
  const t = text.replace(/[\s\u00a0]/g, '').replace(/^R/i, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const cents = Math.round(Number(t) * 100)
  return Number.isSafeInteger(cents) && cents <= 2_000_000_000 ? cents : null
}

export function centsToRandsText(cents: number): string {
  return (cents / 100).toFixed(2)
}

export const METHOD_LABEL: Record<string, string> = { eft: 'EFT', cash: 'Cash', card: 'Card', other: 'Other' }

/** An order still awaiting payment that the buyer has already sent proof for: the shop's "check the bank" queue. */
export function hasProofPending(o: Pick<Order, 'status' | 'proof_uploaded_at'>): boolean {
  return o.status === 'pending_payment' && o.proof_uploaded_at !== null
}

export const ACTION_COPY: Record<OrderAction, { label: string; prompt: string; confirm: string; field: string | null }> = {
  pay:    { label: 'Mark Paid', prompt: 'Bank reference', confirm: 'Confirm paid', field: 'e.g. EFT ref' },
  fulfil: { label: 'Fulfil', prompt: '', confirm: 'Confirm fulfil', field: null },
  cancel: { label: 'Cancel', prompt: 'Reason', confirm: 'Confirm cancel', field: 'Why is it cancelled?' },
  refund: { label: 'Refund', prompt: 'Reason', confirm: 'Confirm refund', field: 'Why is it refunded?' },
}

/** Which transitions apply to an order's status; refund is admin-only (the RPC enforces it as well). */
export function actionsFor(status: string, isAdmin: boolean): OrderAction[] {
  if (status === 'pending_payment') return ['pay', 'cancel']
  if (status === 'paid') return isAdmin ? ['fulfil', 'refund'] : ['fulfil']
  if (status === 'fulfilled') return isAdmin ? ['refund'] : []
  return []
}
