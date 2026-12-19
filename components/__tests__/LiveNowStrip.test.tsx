import { describe, expect, it, vi } from 'vitest'
import { wordsFor } from '@/lib/wording'
import { render, screen } from '@testing-library/react'

const listLiveMatches = vi.fn()
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/lib/db/cricket', () => ({ listLiveMatches: (...a: unknown[]) => listLiveMatches(...a) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useClub: () => ({ name: 'Trial Cricket Club', shortName: 'TCC', logoUrl: null }) }))

import LiveNowStrip from '../LiveNowStrip'

describe('LiveNowStrip', () => {
  it('links each in-progress match to its live scorecard', async () => {
    listLiveMatches.mockResolvedValue([{ match: { id: 'm1', status: 'in_progress', opponent: { canonical_name: 'Northcliff Cricket Club' }, team: { name: 'Saturday League Div 1' }, competition: { name: 'Saturday League Div 1' } }, innings: [], inningsRows: [] }])
    render(<LiveNowStrip />)
    const link = await screen.findByRole('link', { name: /Trial Cricket Club v Northcliff Cricket Club/ })
    expect(link).toHaveAttribute('href', '/matches/m1')
    expect(link).toHaveTextContent('LIVE')
    expect(link).toHaveTextContent('Saturday League Div 1')
  })
  it('shows one strip per live match', async () => {
    const m = (id: string, opp: string) => ({ match: { id, status: 'in_progress', opponent: { canonical_name: opp }, team: { name: 'Div 1' }, competition: { name: 'Div 1' } }, innings: [], inningsRows: [] })
    listLiveMatches.mockResolvedValue([m('a', 'Northcliff'), m('b', 'Wanderers')])
    render(<LiveNowStrip />)
    expect(await screen.findAllByRole('link')).toHaveLength(2)
  })
  it('renders nothing when no match is live', async () => {
    listLiveMatches.mockResolvedValue([])
    const { container } = render(<LiveNowStrip />)
    await vi.waitFor(() => expect(listLiveMatches).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
