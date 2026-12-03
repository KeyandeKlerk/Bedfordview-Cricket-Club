import type { Product } from '@/lib/db/commerce'

export const ALL_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL']

/** The editable fields of a product row (what upsertProduct accepts). */
export function productInput(p: Product) {
  return {
    id: p.id, name: p.name, description: p.description, category: p.category, membership_tier: p.membership_tier,
    price_cents: p.price_cents, sizes: p.sizes, image_path: p.image_path, is_active: p.is_active,
  }
}

export function formatPrice(cents: number) {
  return `R ${(cents / 100).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
