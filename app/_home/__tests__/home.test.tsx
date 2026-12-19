import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { aboutCards } from '../About'
import ClubPreview from '../ClubPreview'

const labels = (l: { label: string }[]) => l.map(c => c.label)

it('the cards follow the parts the club has', () => {
  expect(labels(aboutCards(null))).toEqual(['Fixtures', 'Results', 'Live scores'])
  expect(labels(aboutCards(['shop', 'memberships']))).toEqual(['Membership', 'Shop', 'Contact'])
  expect(labels(aboutCards(['matches']))).toEqual(['Fixtures', 'Results', 'Contact'])
  expect(labels(aboutCards([]))).toEqual(['Contact'])
})

it('shows what is sold and the news, or nothing at all', () => {
  const { container, rerender } = render(<ClubPreview products={[]} articles={[]} shopLabel="Shop" currency="ZAR" />)
  expect(container).toBeEmptyDOMElement()
  rerender(<ClubPreview products={[{ id: 'p', name: 'Club cap', price_cents: 15000 } as never]} articles={[]} shopLabel="Shop" currency="ZAR" />)
  expect(screen.getByRole('link', { name: /Club cap/ })).toHaveAttribute('href', '/club/shop')
  expect(screen.queryByText('News')).not.toBeInTheDocument()
})
