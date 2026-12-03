import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import ScoringLayout, { TABLET_SIDEWAYS_QUERY, TWO_COLUMN_QUERY } from '../ScoringLayout'

/** A controllable matchMedia: `matches` is true for TABLET_SIDEWAYS_QUERY while `sideways` is set. */
function mockMatchMedia(initial: boolean) {
  let sideways = initial
  const listeners = new Set<() => void>()
  const matchMedia = vi.fn((query: string) => ({
    get matches() { return query === TABLET_SIDEWAYS_QUERY && sideways },
    media: query,
    addEventListener: (_: string, l: () => void) => { listeners.add(l) },
    removeEventListener: (_: string, l: () => void) => { listeners.delete(l) },
  }))
  vi.stubGlobal('matchMedia', matchMedia)
  return { set(v: boolean) { sideways = v; listeners.forEach(l => l()) } }
}

afterEach(() => { vi.unstubAllGlobals() })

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
    mockMatchMedia(true)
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

  it('not a tablet sideways: no tab or tabpanel roles even when tabs are offered', () => {
    mockMatchMedia(false)
    render(<ScoringLayout {...base} scorecardTabs tab="match" scorecardTab={<div>card</div>} />)
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument()
    expect(screen.getByText('match panel')).toBeInTheDocument()
  })

  it('without matchMedia (SSR-safe default) there are no tabs', () => {
    vi.stubGlobal('matchMedia', undefined)
    render(<ScoringLayout {...base} scorecardTabs tab="match" />)
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('the tabs follow the screen as it rotates', () => {
    const mm = mockMatchMedia(false)
    render(<ScoringLayout {...base} scorecardTabs tab="match" />)
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    act(() => mm.set(true))
    expect(screen.getByRole('tabpanel', { name: 'Match' })).toHaveTextContent('match panel')
    act(() => mm.set(false))
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument()
  })
})
