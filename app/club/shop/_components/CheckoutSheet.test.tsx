import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CheckoutSheet } from './CheckoutSheet'
import type { ShopState } from '../_lib/useShop'

describe('CheckoutSheet accessibility', () => {
  it('is a dialog with labelled fields and closes on Escape', () => {
    const setCheckoutOpen = vi.fn()
    const shop = {
      userId: null, readOnly: false, roTitle: undefined, formatPrice: (c: number) => `R${c / 100}`, cart: [], setCheckoutOpen,
      submitting: false, submitError: '', buyers: [], orderingForPlayerId: null, setOrderingForPlayerId: vi.fn(),
      form: { customerName: 'A', customerEmail: 'a@b.c', phone: '', street: '', city: '', province: '', postalCode: '' },
      setForm: vi.fn(), cartTotal: 0, handleCheckout: vi.fn(),
    } as unknown as ShopState
    render(<CheckoutSheet shop={shop} />)
    expect(screen.getByRole('dialog', { name: 'Complete your order' })).toBeTruthy()
    for (const name of ['Full name', 'Email address', 'Phone number', 'Street address', 'City or suburb', 'Province', 'Postal code']) {
      expect(screen.getByLabelText(name)).toBeTruthy()
    }
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(setCheckoutOpen).toHaveBeenCalledWith(false)
  })
})
