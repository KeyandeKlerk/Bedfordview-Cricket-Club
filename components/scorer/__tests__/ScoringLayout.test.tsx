import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ScoringLayout, { TABLET_SIDEWAYS_QUERY, TWO_COLUMN_QUERY } from '../ScoringLayout'

const base = { banners: null, top: <div>top</div>, match: <div>match panel</div>, pad: <div>pad</div> }

describe('ScoringLayout', () => {
  it('the tablet query is the two-column query on a screen at least 900×600, and the CSS uses both', () => {
    expect(TABLET_SIDEWAYS_QUERY).toBe(`${TWO_COLUMN_QUERY} and (min-width: 900px) and (min-height: 600px)`)
    const { container } = render(<ScoringLayout {...base} />)
    const css = container.querySelector('style')!.textContent!
    expect(css).toContain(`@media ${TWO_COLUMN_QUERY} {`)
    expect(css).toContain(`@media ${TABLET_SIDEWAYS_QUERY} {`)
  })

  it('no tabs unless asked for', () => {
    render(<ScoringLayout {...base} />)
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('tabs switch the left panel; the scorecard content shows only on its tab', () => {
    const onTab = vi.fn()
    const { rerender } = render(<ScoringLayout {...base} scorecardTabs tab="match" onTab={onTab} scorecardTab={<div>card</div>} />)
    expect(screen.getByRole('tab', { name: 'Match' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText('card')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Scorecard' }))
    expect(onTab).toHaveBeenCalledWith('scorecard')
    rerender(<ScoringLayout {...base} scorecardTabs tab="scorecard" onTab={onTab} scorecardTab={<div>card</div>} />)
    expect(screen.getByRole('tab', { name: 'Scorecard' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: 'Scorecard' })).toHaveTextContent('card')
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowLeft' })
    expect(onTab).toHaveBeenLastCalledWith('match')
  })
})
