import type { OrderLine } from '@/lib/db/commerce'

export type CartItem = { productId: string; name: string; size: string; qty: number; unitCents: number }

export function formatMoney(cents: number, currency = 'ZAR'): string {
  try {
    return new Intl.NumberFormat('en-ZA', { style: 'currency', currency }).format(cents / 100).replace(/ /g, ' ')
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`
  }
}

export function cartTotalCents(cart: CartItem[]): number {
  return cart.reduce((sum, i) => sum + i.unitCents * i.qty, 0)
}

export function cartCount(cart: CartItem[]): number {
  return cart.reduce((sum, i) => sum + i.qty, 0)
}

export function cartToLines(cart: CartItem[]): OrderLine[] {
  return cart.map((i) => ({ product_id: i.productId, size: i.size || null, qty: i.qty }))
}

/** Adds one unit; same product + size merges. Quantity is capped at the RPC's per-line limit (20). */
export function addToCart(cart: CartItem[], item: Omit<CartItem, 'qty'>): CartItem[] {
  const hit = cart.find((c) => c.productId === item.productId && c.size === item.size)
  if (!hit) return [...cart, { ...item, qty: 1 }]
  return cart.map((c) => (c === hit ? { ...c, qty: Math.min(20, c.qty + 1) } : c))
}

export function setQty(cart: CartItem[], productId: string, size: string, qty: number): CartItem[] {
  if (qty <= 0) return cart.filter((c) => !(c.productId === productId && c.size === size))
  return cart.map((c) => (c.productId === productId && c.size === size ? { ...c, qty: Math.min(20, qty) } : c))
}

export type Address = { street: string; city: string; province: string; postalCode: string }

/** Single text column in the schema (max 500). */
export function formatShippingAddress(a: Address): string {
  return [a.street.trim(), a.city.trim(), `${a.province.trim()} ${a.postalCode.trim()}`.trim()].filter(Boolean).join('\n')
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** Mirrors create_order limits; returns an error message or null. */
export function validateCustomer(c: { name: string; email: string; phone?: string; shipping_address?: string }): string | null {
  const name = c.name.trim()
  if (!name || name.length > 120) return 'Please enter your name (at most 120 characters).'
  const email = c.email.trim()
  if (email.length > 254 || !EMAIL_RE.test(email)) return 'Please enter a valid email address.'
  if ((c.phone ?? '').trim().length > 40) return 'Phone number is too long.'
  if ((c.shipping_address ?? '').trim().length > 500) return 'The delivery address is too long.'
  return null
}
