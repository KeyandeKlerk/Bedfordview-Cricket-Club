import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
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

  it('no tabs anywhere: the scorecard is never a tab', () => {
    mockMatchMedia(true)
    render(<ScoringLayout {...base} scorecard={<div>card</div>} />)
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it('a tablet sideways: the scorecard is always open under the match panel, beside the pad', () => {
    mockMatchMedia(true)
    render(<ScoringLayout {...base} scorecard={<div>card</div>} />)
    expect(screen.getByText('match panel')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Scorecard' })).toHaveTextContent('card')
    expect(screen.getByTestId('scoring-pad')).toHaveTextContent('pad')
  })

  it('not a tablet sideways: no scorecard region (it opens as a dialog there)', () => {
    mockMatchMedia(false)
    render(<ScoringLayout {...base} scorecard={<div>card</div>} />)
    expect(screen.queryByRole('region', { name: 'Scorecard' })).not.toBeInTheDocument()
    expect(screen.getByText('match panel')).toBeInTheDocument()
  })

  it('without matchMedia (SSR-safe default) there is no scorecard region', () => {
    vi.stubGlobal('matchMedia', undefined)
    render(<ScoringLayout {...base} scorecard={<div>card</div>} />)
    expect(screen.queryByRole('region', { name: 'Scorecard' })).not.toBeInTheDocument()
  })

  it('the scorecard follows the screen as it rotates', () => {
    const mm = mockMatchMedia(false)
    render(<ScoringLayout {...base} scorecard={<div>card</div>} />)
    expect(screen.queryByRole('region', { name: 'Scorecard' })).not.toBeInTheDocument()
    act(() => mm.set(true))
    expect(screen.getByRole('region', { name: 'Scorecard' })).toHaveTextContent('card')
    act(() => mm.set(false))
    expect(screen.queryByRole('region', { name: 'Scorecard' })).not.toBeInTheDocument()
  })
})
