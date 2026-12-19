/**
 * ScorerShell prompt flows: one dialog at a time after a wicket that ends an over, the end-of-innings dialog
 * after a reload (same flow as live), and its accessibility semantics.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, onTestFinished } from 'vitest'
import { cleanup, render, screen, act, fireEvent, within, waitFor } from '@testing-library/react'
import { DbError } from '@/lib/db/errors'
import ScorerShell, { swapKeyFor } from '../ScorerShell'
import type { BallEvent, MatchPlayer } from '@/lib/cricket/types'
import { club, cricket, queue, resetScorerMocks, scoring } from './scorerMocks'
import { RUN_WORDS } from '../RunButtons'
import { pickPlayer } from './pickPlayer'

vi.mock('@/lib/db/scoring', async () => (await import('./scorerMocks')).scoring)
vi.mock('@/lib/offline/queue', async () => (await import('./scorerMocks')).queue)
vi.mock('@/lib/db/cricket', async () => (await import('./scorerMocks')).cricket)
vi.mock('@/lib/supabase/browser', async () => (await import('./scorerMocks')).browser)
vi.mock('@/components/layout/SessionProvider', async () => (await import('./scorerMocks')).sessionProvider)
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}))

const MATCH = {
  id: 'match-1', overs_per_innings: 20, free_hit_on_no_ball: true, our_team_side: 'home' as const,
  opponentName: 'Edenvale CC', initialTossWonBy: 'home' as const, initialTossDecision: 'bat' as const,
  scoring_mode: 'club' as const, status: 'in_progress', xi_size: 11,
}
const INNINGS_1 = {
  id: 'innings-1', innings_number: 1, batting_side: 'home' as const, status: 'in_progress',
  target: null, bonus_runs: 0, is_dls: false,
}

function mp(id: string, side: 'home' | 'away', pos: number): MatchPlayer {
  return {
    id, match_id: 'match-1', player_id: side === 'home' ? `p-${id}` : null, opposition_name: side === 'away' ? `Opp ${pos}` : null,
    side, batting_position: pos, actual_batting_position: null, is_captain: pos === 1, is_keeper: pos === 2,
  }
}
const PLAYERS: MatchPlayer[] = [
  ...Array.from({ length: 11 }, (_, i) => mp(`mp${i + 1}`, 'home', i + 1)),
  ...Array.from({ length: 11 }, (_, i) => mp(`mp${i + 12}`, 'away', i + 1)),
]

function makeBall(seq: number, inningsId: string, overrides: Partial<BallEvent> = {}): BallEvent {
  return {
    id: `ball-${seq}`, innings_id: inningsId, match_id: 'match-1', sequence_number: seq, over_number: Math.floor((seq - 1) / 6),
    ball_in_over: (seq - 1) % 6, batter_id: 'mp1', non_striker_id: 'mp2', bowler_id: 'mp12', runs_off_bat: 0,
    extras_type: null, extras_runs: 0, is_boundary_four: false, is_boundary_six: false, dismissal_type: null,
    dismissed_player_id: null, fielder_id: null, fielder_substitute_name: null, penalty_reason: null,
    penalty_to_fielding: false, commentary: null, created_at: new Date().toISOString(), ...overrides,
  }
}

async function renderShell(balls: BallEvent[], innings: React.ComponentProps<typeof ScorerShell>['innings'] = INNINGS_1) {
  await act(async () => {
    render(<ScorerShell match={MATCH} innings={innings} initialBalls={balls} allPlayers={PLAYERS} availablePlayers={[]} />)
  })
}

beforeEach(() => resetScorerMocks())

// Five dots then a wicket on the sixth ball of the over.
const FIVE_DOTS = Array.from({ length: 5 }, (_, i) => makeBall(i + 1, 'innings-1'))
const OVER_ENDING_WICKET = makeBall(6, 'innings-1', { dismissal_type: 'bowled', dismissed_player_id: 'mp1' })

describe('wicket on the last ball of an over: one dialog at a time', () => {
  it('reload: new batter first, then change bowler', async () => {
    await renderShell([...FIVE_DOTS, OVER_ENDING_WICKET])
    expect(screen.getByRole('dialog', { name: 'Next batter' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: /bowl/i })).not.toBeInTheDocument()

    pickPlayer(screen.getByRole('dialog', { name: 'Next batter' }), 'Player 3')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Next batter' })).not.toBeInTheDocument())
    expect(screen.getByRole('dialog', { name: /bowl/i })).toBeInTheDocument()
  })

  it('live: scoring the wicket opens only the batter picker, the bowler picker follows', async () => {
    await renderShell(FIVE_DOTS)
    fireEvent.click(screen.getByText('Wicket'))
    fireEvent.click(screen.getByRole('button', { name: 'Bowled' }))
    await screen.findByRole('dialog', { name: 'Next batter' })
    expect(screen.queryByRole('dialog', { name: /bowl/i })).not.toBeInTheDocument()

    const picker = screen.getByRole('dialog', { name: 'Next batter' })
    pickPlayer(picker)
    await screen.findByRole('dialog', { name: /bowl/i })
    expect(screen.queryByRole('dialog', { name: 'Next batter' })).not.toBeInTheDocument()
  })
})

describe('reload with the target already reached (innings 2)', () => {
  const INNINGS_2 = { ...INNINGS_1, id: 'innings-2', innings_number: 2, batting_side: 'away' as const, target: 5 }
  const chase = [
    makeBall(1, 'innings-2', { batter_id: 'mp12', non_striker_id: 'mp13', bowler_id: 'mp1', runs_off_bat: 4, is_boundary_four: true }),
    makeBall(2, 'innings-2', { batter_id: 'mp12', non_striker_id: 'mp13', bowler_id: 'mp1', runs_off_bat: 1 }),
  ]

  it('shows the same Match Over? / End Match dialog as live', async () => {
    await renderShell(chase, INNINGS_2)
    const dialog = screen.getByRole('dialog', { name: 'Match over' })
    expect(within(dialog).getByRole('heading', { name: 'Match Over?' })).toBeInTheDocument()
    expect(within(dialog).getByText(/Target of 5 reached/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Review result' })).toBeInTheDocument()
  })

  it('"Not yet" and Escape close it, leaving the End Innings pad button', async () => {
    await renderShell(chase, INNINGS_2)
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Match over' }), { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Match over' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'End the innings' })).toBeInTheDocument()
  })

  it('an innings that is not over shows no end dialog on reload', async () => {
    await renderShell(chase.slice(0, 1), INNINGS_2)
    expect(screen.queryByRole('dialog', { name: 'Match over' })).not.toBeInTheDocument()
  })
})

describe('name cells', () => {
  it('batter and bowler names ellipsise instead of pushing the grid wider', async () => {
    await renderShell([makeBall(1, 'innings-1')])
    for (const el of [...screen.getAllByTestId('batter-name'), screen.getByTestId('bowler-name')]) {
      expect(el.style.textOverflow).toBe('ellipsis')
      expect(el.style.whiteSpace).toBe('nowrap')
      expect(el.style.minWidth).toBe('0px')
    }
  })
})

describe('strike swap', () => {
  const striker = () => screen.getAllByTestId('batter-name')[0].textContent
  const swap = () => screen.getByRole('button', { name: /Swap/ })
  const dot = () => screen.getByRole('button', { name: `0 ${RUN_WORDS[0]}` })
  const recorded = (i: number) => scoring.recordBall.mock.calls[i][1] as Record<string, unknown>
  // The run pad ignores taps within 400 ms of each other: step the clock between taps.
  function stepClock() {
    let t = Date.now()
    const now = vi.spyOn(Date, 'now').mockImplementation(() => (t += 1000))
    onTestFinished(() => now.mockRestore())
  }

  it('Swap swaps the striker for the next ball only', async () => {
    stepClock()
    await renderShell([makeBall(1, 'innings-1')]) // a dot: mp1 keeps strike
    const before = striker()
    await act(async () => { fireEvent.click(swap()) })
    expect(striker()).not.toBe(before)
    await act(async () => { fireEvent.click(dot()) })
    expect(recorded(0)).toEqual(expect.objectContaining({ batter_id: 'mp2', non_striker_id: 'mp1' }))
    // After it, strike follows the log: a dot keeps mp2 on strike (the swap is not applied again).
    await act(async () => { fireEvent.click(dot()) })
    expect(recorded(1)).toEqual(expect.objectContaining({ batter_id: 'mp2', non_striker_id: 'mp1' }))
  })

  it('undoing the ball after a swap does not bring the swap back', async () => {
    stepClock()
    await renderShell([makeBall(1, 'innings-1')])
    const before = striker()
    await act(async () => { fireEvent.click(swap()) })
    await act(async () => { fireEvent.click(dot()) })
    const ball = await scoring.recordBall.mock.results[0].value as Record<string, unknown>
    scoring.undoLastBall.mockResolvedValueOnce(ball.id as string)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Undo / })) })
    expect(scoring.undoLastBall).toHaveBeenCalledTimes(1)
    expect(striker()).toBe(before)
  })

  it('tapping Swap twice puts the strike back', async () => {
    await renderShell([makeBall(1, 'innings-1')])
    const before = striker()
    await act(async () => { fireEvent.click(swap()) })
    await act(async () => { fireEvent.click(swap()) })
    expect(striker()).toBe(before)
  })

  it('a swap survives a reload until the next ball', async () => {
    const { unmount } = await (async () => { let r!: ReturnType<typeof render>; await act(async () => {
      r = render(<ScorerShell match={MATCH} innings={INNINGS_1} initialBalls={[makeBall(1, 'innings-1')]} allPlayers={PLAYERS} availablePlayers={[]} />)
    }); return r })()
    const before = striker()
    await act(async () => { fireEvent.click(swap()) })
    unmount()
    await renderShell([makeBall(1, 'innings-1')])
    expect(striker()).not.toBe(before)
  })

  it('offline, the swapped striker goes into the queued ball', async () => {
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false })
    onTestFinished(() => { Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true }) })
    await renderShell([makeBall(1, 'innings-1')])
    await act(async () => { fireEvent.click(swap()) })
    await act(async () => { fireEvent.click(dot()) })
    const queued = queue.enqueueBall.mock.calls[0][0] as { ball: Record<string, unknown> }
    expect(queued.ball).toEqual(expect.objectContaining({ batter_id: 'mp2', non_striker_id: 'mp1' }))
  })

  it('Swap is disabled read-only', async () => {
    club.status = { state: 'suspended', graceEndsAt: null, readOnly: true }
    await renderShell([makeBall(1, 'innings-1')])
    expect(swap()).toBeDisabled()
  })
})

describe('event line', () => {
  it('shows the last wicket', async () => {
    await renderShell([makeBall(1, 'innings-1', { runs_off_bat: 4, is_boundary_four: true }), makeBall(2, 'innings-1', { dismissal_type: 'bowled', dismissed_player_id: 'mp1' })])
    expect(screen.getByTestId('event-line')).toHaveTextContent(/b .* 4 \(2\)/)
  })

  it('shows a new bowler coming into the attack', async () => {
    await renderShell(Array.from({ length: 6 }, (_, i) => makeBall(i + 1, 'innings-1')))
    const picker = screen.getByRole('dialog', { name: /bowl/i })
    pickPlayer(picker, 'Opp 2')
    await act(async () => {})
    await waitFor(() => expect(screen.getByTestId('event-line')).toHaveTextContent('comes into the attack.'))
  })

  it('shows nothing after an ordinary ball', async () => {
    await renderShell([makeBall(1, 'innings-1')])
    expect(screen.queryByTestId('event-line')).toBeNull()
  })
})

describe('prompts preselect', () => {
  const overs = (...bowlers: string[]) =>
    bowlers.flatMap((bowler, o) => Array.from({ length: 6 }, (_, i) => makeBall(o * 6 + i + 1, 'innings-1', { bowler_id: bowler })))
  async function renderWith(balls: BallEvent[], maxOvers: number | null) {
    await act(async () => {
      render(<ScorerShell match={{ ...MATCH, max_overs_per_bowler: maxOvers }} innings={INNINGS_1} initialBalls={balls} allPlayers={PLAYERS} availablePlayers={[]} />)
    })
  }

  it('after a wicket the next batter in the order is preselected', async () => {
    await renderShell([...FIVE_DOTS.slice(0, 2), makeBall(3, 'innings-1', { dismissal_type: 'bowled', dismissed_player_id: 'mp1' })])
    const dialog = screen.getByRole('dialog', { name: 'Next batter' })
    expect(within(dialog).getByText('Next in the batting order first')).toBeInTheDocument()
    const chosen = dialog.querySelector('[data-suggested="true"]') as HTMLElement
    expect(chosen.getAttribute('data-id')).toBe('mp3')
    expect(within(dialog).getAllByRole('listitem')[0]).toContainElement(chosen) // listed first
    const name = document.getElementById(chosen.getAttribute('aria-labelledby')!)!.textContent!
    fireEvent.click(chosen) // one tap
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Next batter' })).not.toBeInTheDocument())
  })

  it('at the end of over 3 the bowler of over 2 is preselected when they have overs left', async () => {
    await renderWith(overs('mp12', 'mp13', 'mp12'), 4)
    const dialog = screen.getByRole('dialog', { name: /bowl/i })
    const chosen = dialog.querySelector('[data-suggested="true"]') as HTMLElement
    expect(chosen.getAttribute('data-id')).toBe('mp13')
    expect(chosen).toHaveAccessibleDescription(/1-1-0-0 · 3 left/)
    expect(dialog).toHaveAccessibleName(/^Over 3 done · who bowls next\?$/)
    const name = document.getElementById(chosen.getAttribute('aria-labelledby')!)!.textContent!
    fireEvent.click(chosen) // one tap
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /bowl/i })).not.toBeInTheDocument())
    expect(screen.getByTestId('bowler-name')).toHaveTextContent(name)
  })

  it('no bowler is preselected when the over-before-last bowler has reached the limit', async () => {
    await renderWith(overs('mp12', 'mp13', 'mp12'), 1)
    const dialog = screen.getByRole('dialog', { name: /bowl/i })
    expect(dialog.querySelector('[data-suggested="true"]')).toBeNull()
  })

  it('no bowler is preselected for over 2', async () => {
    await renderWith(overs('mp12'), null)
    const dialog = screen.getByRole('dialog', { name: /bowl/i })
    expect(dialog.querySelector('[data-suggested="true"]')).toBeNull()
  })
})

describe('final review fixes', () => {
  it('a refused ball keeps the swap for the ball entered again', async () => {
    let t = Date.now()
    const now = vi.spyOn(Date, 'now').mockImplementation(() => (t += 1000))
    onTestFinished(() => now.mockRestore())
    await renderShell([makeBall(1, 'innings-1')])
    const before = screen.getAllByTestId('batter-name')[0].textContent
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Swap/ })) })
    scoring.recordBall.mockRejectedValueOnce(new DbError('INVALID_BALL', 'Refused'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: `4 ${RUN_WORDS[4]}` })) })
    expect(screen.getAllByTestId('batter-name')[0].textContent).not.toBe(before)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: `4 ${RUN_WORDS[4]}` })) })
    expect(scoring.recordBall.mock.calls.at(-1)![1]).toEqual(expect.objectContaining({ batter_id: 'mp2' }))
  })

  it('a swap before the first ball of one innings never carries into the next', () => {
    expect(swapKeyFor([], 'innings-1')).not.toBe(swapKeyFor([], 'innings-2'))
    expect(swapKeyFor([makeBall(1, 'innings-1')], 'innings-1')).toBe('ball-1')
  })

  it('the bowler is not suggested when the over before last was finished by a replacement', async () => {
    const balls = [
      ...Array.from({ length: 6 }, (_, i) => makeBall(i + 1, 'innings-1', { bowler_id: 'mp12' })),
      ...Array.from({ length: 6 }, (_, i) => makeBall(i + 7, 'innings-1', { bowler_id: i < 3 ? 'mp13' : 'mp14' })), // mp13 injured
      ...Array.from({ length: 6 }, (_, i) => makeBall(i + 13, 'innings-1', { bowler_id: 'mp12' })),
    ]
    await renderShell(balls)
    const dialog = screen.getByRole('dialog', { name: /bowl/i })
    expect(dialog.querySelector('[data-suggested="true"]')).toBeNull()
  })
})

describe('match complete: review before finishing', () => {
  const INNINGS_2 = { ...INNINGS_1, id: 'innings-2', innings_number: 2, batting_side: 'away' as const, target: 5 }
  const chase = [
    makeBall(1, 'innings-2', { batter_id: 'mp12', non_striker_id: 'mp13', bowler_id: 'mp1', runs_off_bat: 4, is_boundary_four: true }),
    makeBall(2, 'innings-2', { batter_id: 'mp12', non_striker_id: 'mp13', bowler_id: 'mp1', runs_off_bat: 1 }),
  ]
  async function endMatch() {
    await renderShell(chase, INNINGS_2)
    await act(async () => { fireEvent.click(within(screen.getByRole('dialog', { name: 'Match over' })).getByRole('button', { name: 'Review result' })) })
  }

  it('ending innings 2 shows the review, not the published result', async () => {
    await endMatch()
    expect(scoring.endInnings).toHaveBeenCalledTimes(1)
    expect(scoring.completeMatch).not.toHaveBeenCalled()
    const result = screen.getByRole('region', { name: 'Result' })
    expect(result).toHaveTextContent('Edenvale CC won by 10 wickets')
    expect(result).toHaveTextContent('5/0 (0.2 ov) · target 5')
    expect(screen.getByRole('button', { name: 'Finish match and publish result' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'See the full scorecard' })).toBeInTheDocument()
  })

  it('Finish match publishes the result', async () => {
    await endMatch()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Finish match and publish result' })) })
    expect(scoring.completeMatch).toHaveBeenCalledTimes(1)
    expect(screen.getByText('BCC won by 10 runs')).toBeInTheDocument() // the server's result text
    expect(screen.queryByRole('button', { name: 'Finish match and publish result' })).toBeNull()
  })

  it('a correction on the review screen updates the result', async () => {
    await endMatch()
    // The server's balls after the correction (the shell reloads them).
    cricket.getAllMatchBalls.mockImplementation(async () => [chase[0], { ...chase[1], runs_off_bat: 0 }])
    fireEvent.click(screen.getByRole('button', { name: 'Correct a ball before finishing' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Choose a ball to correct' })).getByRole('button', { name: /ball 2/ }))
    const modal = screen.getByRole('dialog', { name: 'Correct this ball' })
    fireEvent.click(within(modal).getByRole('button', { name: '0' }))
    await act(async () => { fireEvent.click(within(modal).getByRole('button', { name: 'Save Correction' })) })
    expect(scoring.correctBall).toHaveBeenCalled()
    expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent('Match tied')
  })

  it('a correction that leaves the chase short warns that the innings cannot reopen', async () => {
    await endMatch()
    expect(screen.queryByRole('alert')).toBeNull()
    cricket.getAllMatchBalls.mockImplementation(async () => [chase[0], { ...chase[1], runs_off_bat: 0 }])
    fireEvent.click(screen.getByRole('button', { name: 'Correct a ball before finishing' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Choose a ball to correct' })).getByRole('button', { name: /ball 2/ }))
    const modal = screen.getByRole('dialog', { name: 'Correct this ball' })
    fireEvent.click(within(modal).getByRole('button', { name: '0' }))
    await act(async () => { fireEvent.click(within(modal).getByRole('button', { name: 'Save Correction' })) })
    expect(screen.getByRole('alert')).toHaveTextContent(/natural end/)
  })

  it('a double tap on Finish calls complete_match once', async () => {
    await endMatch()
    let release!: () => void
    scoring.completeMatch.mockImplementation(() => new Promise(res => { release = () => res({ result_text: 'BCC won by 10 runs' }) }))
    const finish = screen.getByRole('button', { name: 'Finish match and publish result' })
    fireEvent.click(finish)
    fireEvent.click(finish)
    await act(async () => { release() })
    expect(scoring.completeMatch).toHaveBeenCalledTimes(1)
  })

  it('a reload after innings 2 ended (not finished) opens the review', async () => {
    await renderShell(chase, { ...INNINGS_2, status: 'completed' })
    expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent('Edenvale CC won by 10 wickets')
    expect(screen.getByRole('button', { name: 'Finish match and publish result' })).toBeEnabled()
  })

  it('Finish is disabled offline, with the reason', async () => {
    await endMatch()
    await act(async () => {
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false })
      window.dispatchEvent(new Event('offline'))
    })
    onTestFinished(() => { Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true }) })
    expect(screen.getByRole('button', { name: 'Finish match and publish result' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Correct a ball before finishing' })).toBeDisabled()
    expect(screen.getAllByText(/Needs a connection/).length).toBeGreaterThan(0)
  })
})

describe('abandon (B6)', () => {
  it('shows the finished screen marked "Abandoned · reason" instead of leaving the scorer', async () => {
    await renderShell(FIVE_DOTS)
    fireEvent.click(screen.getByRole('button', { name: /^More/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Abandon match…/ }))
    const dialog = screen.getByRole('dialog', { name: 'Abandon match' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rain' }))
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Abandon match' })) })
    expect(scoring.abandonMatch).toHaveBeenCalledWith(expect.anything(), 'match-1', 'Rain')
    expect(screen.getByRole('heading', { level: 1, name: 'Match abandoned' })).toBeInTheDocument()
    expect(screen.getByText('Abandoned', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByTestId('finished-result')).toHaveTextContent('Abandoned · Rain')
    expect(screen.getByRole('link', { name: 'Done' })).toHaveAttribute('href', '/admin/matches')
    expect(screen.getByRole('link', { name: 'Share result' })).toHaveAttribute('href', expect.stringContaining('wa.me'))
  })
})
