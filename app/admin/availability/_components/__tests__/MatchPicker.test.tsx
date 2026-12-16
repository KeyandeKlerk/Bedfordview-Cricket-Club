import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MatchPicker } from '../MatchPicker'
import type { Match } from '../../_lib/types'

const match = {
  id: 'm1', match_date: '2026-12-05T08:00:00Z',
  opponent: { canonical_name: 'Northcliff Cricket Club' },
  competition: { name: 'Saturday League' }, team: { name: '1st XI', category: 'senior' },
} as unknown as Match

describe('MatchPicker', () => {
  it('rows are keyboard-operable checkboxes that report their state', async () => {
    const onToggle = vi.fn()
    const { rerender } = render(<MatchPicker matches={[match]} loading={false} selectedIds={new Set()} onToggle={onToggle} />)
    const row = screen.getByRole('checkbox', { name: /Northcliff Cricket Club/ })
    expect(row).toHaveAttribute('aria-checked', 'false')
    row.focus()
    await userEvent.keyboard(' ')
    expect(onToggle).toHaveBeenCalledWith('m1')
    rerender(<MatchPicker matches={[match]} loading={false} selectedIds={new Set(['m1'])} onToggle={onToggle} />)
    expect(screen.getByRole('checkbox', { name: /Northcliff/ })).toHaveAttribute('aria-checked', 'true')
  })
})
