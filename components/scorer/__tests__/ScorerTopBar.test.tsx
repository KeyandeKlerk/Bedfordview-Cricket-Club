import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ScorerTopBar from '../ScorerTopBar'

const base = { runs: 87, wickets: 3, oversDisplay: '12.4', runRate: '6.89', chase: null, backHref: '/admin/matches', onScorecard: () => {}, onOptions: () => {} }

describe('ScorerTopBar', () => {
  it('renders score and overs', () => {
    render(<ScorerTopBar {...base} />)
    expect(screen.getByTestId('score-header')).toHaveTextContent('87/3')
    expect(screen.getByTestId('score-header')).toHaveTextContent('12.4')
  })
  it('shows the chase line when given', () => {
    render(<ScorerTopBar {...base} chase="Need 42 off 44 · target 129" />)
    expect(screen.getByText('Need 42 off 44 · target 129')).toBeInTheDocument()
  })
  it('calls the handlers', async () => {
    const onScorecard = vi.fn(); const onOptions = vi.fn()
    render(<ScorerTopBar {...base} onScorecard={onScorecard} onOptions={onOptions} />)
    await userEvent.click(screen.getByRole('button', { name: 'Scorecard' }))
    await userEvent.click(screen.getByRole('button', { name: 'Options' }))
    expect(onScorecard).toHaveBeenCalledOnce()
    expect(onOptions).toHaveBeenCalledOnce()
  })
})
