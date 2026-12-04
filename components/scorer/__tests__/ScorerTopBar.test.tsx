import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ScorerTopBar from '../ScorerTopBar'

const base = {
  backHref: '/admin/matches', syncText: null, competition: 'Premier League', oversLimit: 40,
  battingName: 'TCC', bowlingName: 'Kempton Park', runs: 87, wickets: 3, oversDisplay: '12.4', inningsNumber: 1,
  target: null, chase: null, runRate: '6.89', freeHit: false, isDls: false, lastOver: false,
}
const card = () => screen.getByTestId('score-header')

describe('ScorerTopBar', () => {
  it('shows both teams, the batting side highlighted', () => {
    render(<ScorerTopBar {...base} />)
    expect(card()).toHaveTextContent('Premier League · 40 ov')
    expect(card()).toHaveTextContent('● Live')
    const batting = within(card()).getByTestId('batting-row')
    expect(batting).toHaveTextContent('TCC')
    expect(batting).toHaveTextContent('87/3')
    expect(batting).toHaveTextContent('(12.4 ov)')
    expect(batting).toHaveAttribute('aria-current', 'true')
    const other = within(card()).getByTestId('other-row')
    expect(other).toHaveTextContent('Kempton Park')
    expect(other).toHaveTextContent('Yet to bat')
    expect(card()).toHaveTextContent('Run rate 6.89')
  })

  it('innings 2 shows the target and the chase line', () => {
    render(<ScorerTopBar {...base} inningsNumber={2} target={129} chase="Need 42 off 44" />)
    expect(within(card()).getByTestId('other-row')).toHaveTextContent('Target 129')
    expect(screen.getByTestId('chase-line')).toHaveTextContent('Need 42 off 44')
    expect(card()).not.toHaveTextContent('Run rate')
  })

  it('free hit and last over appear in the card line', () => {
    render(<ScorerTopBar {...base} freeHit lastOver />)
    expect(screen.getByTestId('chase-line')).toHaveTextContent('Run rate 6.89')
    expect(screen.getByTestId('chase-line')).toHaveTextContent('Free hit next ball')
    expect(screen.getByTestId('chase-line')).toHaveTextContent('Last over')
  })

  it('the DLS marker shows on a revised chase', () => {
    render(<ScorerTopBar {...base} inningsNumber={2} target={129} chase="Need 42 off 44" isDls />)
    expect(screen.getByTestId('chase-line')).toHaveTextContent('DLS')
  })

  it('online with nothing queued shows all saved', () => {
    render(<ScorerTopBar {...base} syncText="all saved" />)
    expect(screen.getByRole('link', { name: '← Matches' })).toHaveAttribute('href', '/admin/matches')
    expect(screen.getByTestId('bar-status')).toHaveTextContent('● Online · all saved')
  })

  it('offline the bar shows no status (the offline banner says it)', () => {
    render(<ScorerTopBar {...base} />)
    expect(screen.queryByTestId('bar-status')).toBeNull()
  })

  it('Scorecard and Match options live in the pad, not the bar', () => {
    render(<ScorerTopBar {...base} />)
    expect(screen.queryByRole('button', { name: 'Scorecard' })).toBeNull()
    expect(screen.queryByRole('button', { name: /options/i })).toBeNull()
  })
})
