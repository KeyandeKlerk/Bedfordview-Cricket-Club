import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { RightColumn } from '../_components/RightColumn'
import type { DashboardData } from '../_lib/loadDashboard'

const data = (enabled: string[], is_member: boolean) => ({
  session: { playerId: 'p1' }, settings: { short_name: 'RCC' }, recentAll: [], recent: [], email: 'p@example.com', fullName: 'Pat Player', initials: 'PP',
  roleLabel: 'member', membership: { is_member, tier: 'senior', valid_until: '2030-01-01T00:00:00Z' }, enabled,
}) as unknown as DashboardData

it('a non-member is told so only when the club has memberships', () => {
  const { rerender } = render(<RightColumn d={data(['memberships'], false)} />)
  expect(screen.getByText('No active membership this season.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Join this season/ })).toBeInTheDocument()
  rerender(<RightColumn d={data(['shop'], false)} />)
  expect(screen.queryByText('No active membership this season.')).toBeNull()
})

it('a membership already held still shows after memberships are switched off', () => {
  render(<RightColumn d={data(['shop'], true)} />)
  expect(screen.getByText('Active Member')).toBeInTheDocument()
})
