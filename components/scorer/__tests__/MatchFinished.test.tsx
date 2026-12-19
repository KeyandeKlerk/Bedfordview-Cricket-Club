import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import MatchFinished from '../MatchFinished'

const db = vi.hoisted(() => ({
  getMatch: vi.fn(),
  getInningsStates: vi.fn(),
  getScorecard: vi.fn(),
}))
vi.mock('@/lib/db/cricket', () => db)
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useClub: () => ({ shortName: 'LDCC', timezone: 'Africa/Johannesburg' }) }))
vi.mock('next/link', () => ({ default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => <a href={href} className={className}>{children}</a> }))

const base = { matchId: 'm1', matchDate: '2026-12-19T09:00:00Z', ourSide: 'home' as const, ourName: 'LDCC', oppName: 'Reiger Park' }

beforeEach(() => {
  db.getMatch.mockResolvedValue({ result_type: 'win', winning_side: 'home', our_team_side: 'home', result_text: 'LDCC won by 12 runs' })
  db.getInningsStates.mockResolvedValue([
    { batting_side: 'home', total_runs: 150, wickets: 6, legal_balls: 120 },
    { batting_side: 'away', total_runs: 138, wickets: 9, legal_balls: 120 },
  ])
  db.getScorecard.mockResolvedValue({
    innings: [], players: [],
    batting: [{ player_name: 'Pat Player', opposition_name: '', runs: 64, balls_faced: 41, not_out: true }, { player_name: null, opposition_name: 'Dan Poe', runs: 30, balls_faced: 20, not_out: false }],
    bowling: [{ player_name: 'Alex Adams', opposition_name: '', wickets: 3, runs_conceded: 22 }, { player_name: null, opposition_name: 'Eve Ray', wickets: 3, runs_conceded: 30 }],
  })
})

describe('MatchFinished', () => {
  it('badge from the structured result, both totals, top bat and bowler, share and Done', async () => {
    render(<MatchFinished {...base} status="completed" resultText="LDCC won by 12 runs" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Match finished' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('Won')).toBeInTheDocument())
    expect(screen.getByTestId('finished-result')).toHaveTextContent('LDCC won by 12 runs')
    const result = screen.getByRole('region', { name: 'Result' })
    expect(result).toHaveTextContent('LDCC150/6 (20.0 ov)')
    expect(result).toHaveTextContent('Reiger Park138/9 (20.0 ov)')
    expect(result).toHaveTextContent('Top batPat Player 64* (41)')
    expect(result).toHaveTextContent('Top bowlerAlex Adams 3/22')
    expect(result).toHaveTextContent('The result is on the website.')
    const share = decodeURIComponent(screen.getByRole('link', { name: 'Share result' }).getAttribute('href')!)
    expect(share).toContain('LDCC: 150/6 (20.0 ov)')
    expect(share).toContain('✅ LDCC won by 12 runs')
    expect(screen.getByRole('link', { name: 'Done' })).toHaveAttribute('href', '/admin/matches')
  })

  it('a loss is a Lost badge (never parsed from the text)', async () => {
    db.getMatch.mockResolvedValue({ result_type: 'win', winning_side: 'away', our_team_side: 'home', result_text: 'Reiger Park won by 3 wickets' })
    render(<MatchFinished {...base} status="completed" resultText={null} />)
    await waitFor(() => expect(screen.getByText('Lost')).toBeInTheDocument())
    expect(screen.getByTestId('finished-result')).toHaveTextContent('Reiger Park won by 3 wickets')
  })

  it('offline: the result line it already has, and an Abandoned badge without a server read', async () => {
    db.getMatch.mockRejectedValue(new Error('offline'))
    render(<MatchFinished {...base} status="abandoned" resultText={null} abandonReason="Bad light" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Match abandoned' })).toBeInTheDocument()
    expect(screen.getByText('Abandoned')).toBeInTheDocument()
    expect(screen.getByTestId('finished-result')).toHaveTextContent('Abandoned · Bad light')
  })
})
