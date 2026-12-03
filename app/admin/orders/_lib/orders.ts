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

export const ACTION_COPY: Record<OrderAction, { label: string; prompt: string; confirm: string; field: string | null }> = {
  pay:    { label: 'Mark Paid', prompt: 'Payment reference', confirm: 'Confirm paid', field: 'e.g. EFT ref' },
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
