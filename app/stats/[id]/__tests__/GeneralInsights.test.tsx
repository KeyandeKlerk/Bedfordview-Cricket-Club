import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import { expect, it, vi } from 'vitest'
import type { ProfileState } from '../_lib/usePlayerProfile'

const m = vi.hoisted(() => ({ modules: [] as string[] | null }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useModules: () => m.modules }))

import { GeneralInsights } from '../_components/GeneralInsights'

const p = (over: object) => ({
  reliabilityData: [{ times_selected: 4, availability_rate: 90, commitment_rate: 80 }], careerBat: null, careerBowl: null, careerField: null,
  playerImpactScore: 12, reliabilityIndex: 61, matchInfluenceScore: null, ...over,
}) as unknown as ProfileState

it('the reliability figure belongs to team management', () => {
  m.modules = ['team_management']
  const { unmount } = render(<GeneralInsights p={p({})} />)
  expect(screen.getByText('61%')).toBeInTheDocument()
  unmount()
  m.modules = []
  const off = render(<GeneralInsights p={p({})} />)
  expect(screen.getByText('Player Impact Score')).toBeInTheDocument()
  expect(screen.queryByText(/Reliability Index/)).toBeNull()
  expect(screen.queryByText('No availability data')).toBeNull()
  off.unmount()
  // Nothing else to show: no empty panel.
  expect(render(<GeneralInsights p={p({ playerImpactScore: null })} />).container).toBeEmptyDOMElement()
})
