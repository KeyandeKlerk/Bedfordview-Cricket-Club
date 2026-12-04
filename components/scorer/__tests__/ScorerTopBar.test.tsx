import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import ScorerTopBar from '../ScorerTopBar'

const base = { runs: 87, wickets: 3, oversDisplay: '12.4', runRate: '6.89', chase: null, backHref: '/admin/matches' }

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
  it('Scorecard and Match options live in the pad, not the bar', () => {
    render(<ScorerTopBar {...base} />)
    expect(screen.queryByRole('button', { name: 'Scorecard' })).toBeNull()
    expect(screen.queryByRole('button', { name: /options/i })).toBeNull()
  })
})
