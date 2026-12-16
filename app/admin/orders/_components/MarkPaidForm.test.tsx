import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { AdminOrder } from '@/lib/db/commerce'

const markOrderPaid = vi.fn()
vi.mock('@/lib/db/commerce', async (orig) => ({ ...(await orig<typeof import('@/lib/db/commerce')>()), markOrderPaid: (...a: unknown[]) => markOrderPaid(...a) }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))

import { MarkPaidForm } from './MarkPaidForm'

const order = { id: 'o1', reference: 'CLUB-1', amount_total_cents: 45000 } as AdminOrder
const setup = () => {
  const onDone = vi.fn()
  render(<MarkPaidForm order={order} readOnly={false} variant="row" onCancel={vi.fn()} onDone={onDone} onError={vi.fn()} />)
  return { onDone, confirm: screen.getByRole('button', { name: 'Confirm paid' }) as HTMLButtonElement }
}

describe('MarkPaidForm', () => {
  beforeEach(() => markOrderPaid.mockReset().mockResolvedValue(undefined))

  it('starts at the order total and records it without a note', async () => {
    const { onDone, confirm } = setup()
    expect((screen.getByLabelText('Amount received') as HTMLInputElement).value).toBe('450.00')
    fireEvent.change(screen.getByLabelText('Bank reference'), { target: { value: ' EFT-9 ' } })
    fireEvent.click(confirm)
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('o1'))
    expect(markOrderPaid).toHaveBeenCalledWith({}, 'o1', 'EFT-9', { method: 'eft', amountCents: 45000 })
  })

  it('needs a note when the amount differs', async () => {
    const { onDone, confirm } = setup()
    fireEvent.change(screen.getByLabelText('Amount received'), { target: { value: '440,50' } })
    expect(confirm.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/Why does it differ/), { target: { value: 'bank fee' } })
    expect(confirm.disabled).toBe(false)
    fireEvent.change(screen.getByLabelText('Method'), { target: { value: 'cash' } })
    fireEvent.click(confirm)
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(markOrderPaid).toHaveBeenCalledWith({}, 'o1', '', { method: 'cash', amountCents: 44050, overrideNote: 'bank fee' })
  })

  it('refuses an amount that is not money', () => {
    const { confirm } = setup()
    fireEvent.change(screen.getByLabelText('Amount received'), { target: { value: 'lots' } })
    expect(confirm.disabled).toBe(true)
  })
})
