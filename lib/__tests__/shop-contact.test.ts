import { describe, expect, it } from 'vitest'
import { addToCart, cartCount, cartToLines, cartTotalCents, formatMoney, formatShippingAddress, setQty, validateCustomer, type CartItem } from '../shop'
import { validateEnquiry } from '../contact'

const kit = { productId: 'p1', name: 'Shirt', size: 'M', unitCents: 25000 }

describe('cart helpers', () => {
  it('merges same product+size and keeps sizes separate', () => {
    let c: CartItem[] = addToCart([], kit)
    c = addToCart(c, kit)
    c = addToCart(c, { ...kit, size: 'L' })
    expect(c.map((i) => i.qty)).toEqual([2, 1])
    expect(cartCount(c)).toBe(3)
    expect(cartTotalCents(c)).toBe(75000)
  })
  it('setQty removes at 0 and caps at 20', () => {
    const c = addToCart([], kit)
    expect(setQty(c, 'p1', 'M', 0)).toEqual([])
    expect(setQty(c, 'p1', 'M', 99)[0].qty).toBe(20)
  })
  it('maps to RPC lines with null size for unsized', () => {
    expect(cartToLines([{ ...kit, size: '', qty: 2 }])).toEqual([{ product_id: 'p1', size: null, qty: 2 }])
  })
  it('formats money and addresses', () => {
    expect(formatMoney(123456)).toMatch(/^R\s?1\s?234[,.]56$/)
    expect(formatShippingAddress({ street: '1 Main', city: 'Town', province: 'Gauteng', postalCode: '2007' })).toBe('1 Main\nTown\nGauteng 2007')
  })
  it('validates customer like the RPC', () => {
    expect(validateCustomer({ name: 'A', email: 'a@b.co' })).toBeNull()
    expect(validateCustomer({ name: ' ', email: 'a@b.co' })).toBeTruthy()
    expect(validateCustomer({ name: 'A', email: 'nope' })).toBeTruthy()
    expect(validateCustomer({ name: 'A', email: 'a@b.co', shipping_address: 'x'.repeat(501) })).toBeTruthy()
  })
})

describe('validateEnquiry', () => {
  const ok = { name: 'N', email: 'n@x.co', message: 'hi' }
  it('accepts valid', () => expect(validateEnquiry(ok)).toBeNull())
  it('rejects limits', () => {
    expect(validateEnquiry({ ...ok, name: '' })).toBeTruthy()
    expect(validateEnquiry({ ...ok, email: 'x' })).toBeTruthy()
    expect(validateEnquiry({ ...ok, message: ' ' })).toBeTruthy()
    expect(validateEnquiry({ ...ok, message: 'm'.repeat(5001) })).toBeTruthy()
    expect(validateEnquiry({ ...ok, subject: 's'.repeat(201) })).toBeTruthy()
    expect(validateEnquiry({ ...ok, phone: '1'.repeat(51) })).toBeTruthy()
  })
})
