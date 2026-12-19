/**
 * ScorerShell I/O behaviour on the lock-checked scoring RPCs (spec §7.6): the scoring lock lifecycle,
 * read-only modes, online ball submission vs. the offline queue, and the queue's "needs attention" actions.
 * lib/db/scoring, lib/offline/queue and lib/db/cricket are stubbed — these are pure UI tests.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from 'vitest'
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react'
import { dlsTarget } from '@/lib/cricket/dls'
import ScorerShell from '../ScorerShell'
import type { BallEvent, MatchPlayer } from '@/lib/cricket/types'
import { DbError } from '@/lib/db/errors'
import { READ_ONLY_HINT } from '@/lib/club-status'
import type { FlushHooks } from '@/lib/offline/queue'
import { club, cricket, fakeDb, queue, resetScorerMocks, scoring } from './scorerMocks'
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

// ── Fixtures ──────────────────────────────────────────────────────────────────

const MATCH = {
  id: 'match-1',
  overs_per_innings: 20,
  free_hit_on_no_ball: true,
  our_team_side: 'home' as const,
  opponentName: 'Edenvale CC',
  initialTossWonBy: 'home' as const,
  initialTossDecision: 'bat' as const,
  scoring_mode: 'club' as const,
  status: 'in_progress',
  xi_size: 11,
}

const INNINGS = {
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

function makeBall(seq: number, ballInOver: number, overrides: Partial<BallEvent> = {}): BallEvent {
  return {
    id: `ball-${seq}`, innings_id: 'innings-1', match_id: 'match-1', sequence_number: seq, over_number: 0,
    ball_in_over: ballInOver, batter_id: 'mp1', non_striker_id: 'mp2', bowler_id: 'mp12', runs_off_bat: 0,
    extras_type: null, extras_runs: 0, is_boundary_four: false, is_boundary_six: false, dismissal_type: null,
    dismissed_player_id: null, fielder_id: null, fielder_substitute_name: null, penalty_reason: null,
    penalty_to_fielding: false, commentary: null, created_at: new Date().toISOString(), ...overrides,
  }
}
// Mid-over: 3 dot balls, nothing pending.
const BALLS = [makeBall(1, 0), makeBall(2, 1), makeBall(3, 2)]

function setOnline(v: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => v })
}

async function renderShell(balls: BallEvent[] = BALLS, match: typeof MATCH | (Omit<typeof MATCH, 'scoring_mode'> & { scoring_mode: 'professional' }) = MATCH) {
  let result: ReturnType<typeof render> | undefined
  await act(async () => {
    result = render(
      <ScorerShell
        match={match}
        innings={INNINGS}
        initialBalls={balls}
        allPlayers={PLAYERS}
        availablePlayers={[]}
      />
    )
  })
  return result!
}

/** A run key ("1 Single") in the run pad. */
function runButton(n: number) {
  return screen.getByRole('button', { name: `${n} ${RUN_WORDS[n]}` })
}

beforeEach(() => {
  resetScorerMocks()
  setOnline(true)
})

afterEach(() => {
  setOnline(true)
})

// ── Lock lifecycle ────────────────────────────────────────────────────────────

describe('scoring lock', () => {
  it('locks_on_mount_releases_on_pagehide', async () => {
    const { unmount } = await renderShell()
    expect(scoring.acquireLock).toHaveBeenCalledWith(fakeDb, 'match-1', 'session-1')
    expect(scoring.releaseLock).not.toHaveBeenCalled()

    await act(async () => { window.dispatchEvent(new Event('pagehide')) })
    await waitFor(() => expect(scoring.releaseLock).toHaveBeenCalledWith(fakeDb, 'match-1', 'session-1'))

    // Already released: unmounting does not release a second time.
    unmount()
    await act(async () => { await Promise.resolve() })
    expect(scoring.releaseLock).toHaveBeenCalledTimes(1)
  })

  it('pagehide releases with a keepalive request when the access token is known', async () => {
    fakeDb.auth.onAuthStateChange.mockImplementationOnce(((cb: (event: string, session: { access_token: string } | null) => void) => {
      cb('INITIAL_SESSION', { access_token: 'token-1' })
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    }) as never)
    const { unmount } = await renderShell()
    await act(async () => { window.dispatchEvent(new Event('pagehide')) })
    expect(scoring.releaseLockOnUnload).toHaveBeenCalledWith('match-1', 'session-1', 'token-1')
    expect(scoring.releaseLock).not.toHaveBeenCalled()
    unmount()
    await act(async () => { await Promise.resolve() })
    expect(scoring.releaseLockOnUnload).toHaveBeenCalledTimes(1)
    expect(scoring.releaseLock).not.toHaveBeenCalled()
  })

  it('releases on unmount and renews every 30 s while held', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    // waitFor polls with setInterval (faked here), so settle promises by hand.
    const settle = () => act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve() })
    try {
      const { unmount } = await renderShell()
      expect(scoring.renewLock).not.toHaveBeenCalled()
      await act(async () => { vi.advanceTimersByTime(30_000) })
      await settle()
      expect(scoring.renewLock).toHaveBeenCalledWith(fakeDb, 'match-1', 'session-1')
      unmount()
      await settle()
      expect(scoring.releaseLock).toHaveBeenCalledWith(fakeDb, 'match-1', 'session-1')
    } finally {
      vi.useRealTimers()
    }
  })

  it('read_only_when_lock_held', async () => {
    scoring.acquireLock.mockRejectedValueOnce(new DbError('LOCK_HELD', 'Scoring is in progress by Jane S..'))
    await renderShell()

    expect(await screen.findByText('Jane S. is scoring this match. You are viewing it read-only.')).toBeInTheDocument()
    expect(screen.getByText('Wicket').closest('button')).toBeDisabled()
    expect(runButton(1)).toBeDisabled()
    // Nothing is replayed without the lock.
    expect(queue.flushQueue).not.toHaveBeenCalled()

    // No offer yet: no Accept button, just who holds it and how to get it.
    expect(scoring.myPendingHandover).toHaveBeenCalledWith(fakeDb, 'match-1')
    expect(screen.queryByRole('button', { name: 'Accept handover' })).not.toBeInTheDocument()
    expect(screen.getByText(/ask Jane S\. to hand scoring over to you/)).toBeInTheDocument()
  })

  it('names the scorer\'s own other tab or device instead of asking them to hand over to themselves', async () => {
    scoring.acquireLock.mockRejectedValueOnce(new DbError('LOCK_HELD', 'Scoring is in progress in your other tab or device.'))
    await renderShell()

    expect(await screen.findByText(/You are scoring this match in another tab or on another device/)).toBeInTheDocument()
    expect(screen.getByText(/close it and Try again/)).toBeInTheDocument()
    expect(screen.queryByText(/to hand scoring over to you/)).not.toBeInTheDocument()
    expect(runButton(1)).toBeDisabled()
  })

  it('offers "Accept handover" only when the holder has offered it, and takes the lock', async () => {
    scoring.acquireLock.mockRejectedValueOnce(new DbError('LOCK_HELD', 'Scoring is in progress by Jane S..'))
    scoring.myPendingHandover.mockResolvedValue(true)
    const reload = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload } })
    try {
      await renderShell()
      const accept = await screen.findByRole('button', { name: 'Accept handover' })
      await act(async () => { fireEvent.click(accept) })
      expect(scoring.acceptHandover).toHaveBeenCalledWith(fakeDb, 'match-1', 'session-1')
      expect(reload).toHaveBeenCalled()
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }
  })

  it('the read-only view does not pop the new-batter picker over the lock banner', async () => {
    scoring.acquireLock.mockRejectedValueOnce(new DbError('LOCK_HELD', 'Scoring is in progress by Jane S..'))
    await renderShell([...BALLS, makeBall(4, 3, { dismissal_type: 'bowled', dismissed_player_id: 'mp1' })])
    expect(await screen.findByText(/is scoring this match/)).toBeInTheDocument()
    expect(screen.queryByText('Next batter')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Choose next batter/ })).toBeDisabled()
  })

  it('lock_lost_pauses_and_goes_read_only (flush reports NOT_LOCK_HOLDER)', async () => {
    // Taken over for real: renew is refused and the re-acquire finds another holder.
    scoring.renewLock.mockRejectedValue(new DbError('NOT_LOCK_HOLDER'))
    scoring.acquireLock.mockResolvedValueOnce({ held: true, expires_at: '' })
      .mockRejectedValueOnce(new DbError('LOCK_HELD', 'Scoring is in progress by Jane S..'))
    queue.pendingCount.mockResolvedValue(2)
    scoring.getScoringStatus.mockResolvedValue({ match_id: 'match-1', scorer_display_name: 'Jane S.', since: '' })
    queue.flushQueue.mockImplementationOnce(async (_db: unknown, _m: string, _s: string, hooks: FlushHooks) => {
      hooks.onLockLost()
      return 'paused'
    })
    await renderShell()

    expect(await screen.findByText(/Another scorer has taken over scoring for this match\. You are now in read-only mode\. Now scoring: Jane S\./)).toBeInTheDocument()
    expect(screen.getByText('Wicket').closest('button')).toBeDisabled()
    expect(queue.flushQueue).toHaveBeenCalledTimes(1)

    // Coming back online does not restart the queue while read-only.
    await act(async () => { window.dispatchEvent(new Event('online')) })
    expect(queue.flushQueue).toHaveBeenCalledTimes(1)
    // The queued balls are kept (not discarded) for a later handover.
    expect(queue.clearQueue).not.toHaveBeenCalled()
  })

  it('lock_lost_pauses_and_goes_read_only (record_ball reports NOT_LOCK_HOLDER)', async () => {
    // Taken over for real: renew is refused and the re-acquire finds another holder.
    scoring.renewLock.mockRejectedValue(new DbError('NOT_LOCK_HOLDER'))
    scoring.acquireLock.mockResolvedValueOnce({ held: true, expires_at: '' })
      .mockRejectedValueOnce(new DbError('LOCK_HELD', 'Scoring is in progress by Jane S..'))
    scoring.recordBall.mockRejectedValueOnce(new DbError('NOT_LOCK_HOLDER'))
    await renderShell()
    await act(async () => { fireEvent.click(runButton(1)) })

    expect(await screen.findAllByText(/Another scorer has taken over scoring for this match/)).not.toHaveLength(0)
    expect(runButton(2)).toBeDisabled()
    // The refused ball is not queued for replay.
    expect(queue.enqueueBall).not.toHaveBeenCalled()
  })

  it('long outage: on reconnect the lock is renewed before the queue flushes, and nothing goes read-only', async () => {
    setOnline(false)
    await renderShell()
    queue.pendingCount.mockResolvedValue(2)
    queue.flushQueue.mockClear()
    scoring.renewLock.mockClear()
    const order: string[] = []
    scoring.renewLock.mockImplementationOnce(async () => { order.push('renew'); return { held: true, expires_at: '' } })
    queue.flushQueue.mockImplementationOnce(async () => { order.push('flush'); return 'done' })
    setOnline(true)
    await act(async () => { window.dispatchEvent(new Event('online')) })
    await waitFor(() => expect(order).toEqual(['renew', 'flush']))
    expect(screen.queryByTestId('lock-banner')).not.toBeInTheDocument()
  })

  it('a replay refused as NOT_LOCK_HOLDER after an outage revives the lock and flushes again', async () => {
    queue.pendingCount.mockResolvedValue(2)
    queue.flushQueue.mockImplementationOnce(async (_db: unknown, _m: string, _s: string, hooks: FlushHooks) => {
      hooks.onLockLost()
      return 'paused'
    })
    await renderShell()
    await waitFor(() => expect(queue.flushQueue).toHaveBeenCalledTimes(2))
    expect(scoring.renewLock).toHaveBeenCalledWith(fakeDb, 'match-1', 'session-1')
    expect(screen.queryByTestId('lock-banner')).not.toBeInTheDocument()
    expect(screen.getByText('Wicket').closest('button')).not.toBeDisabled()
  })

  it('a ball refused as NOT_LOCK_HOLDER is re-sent after the lock is revived', async () => {
    scoring.recordBall.mockRejectedValueOnce(new DbError('NOT_LOCK_HOLDER'))
    await renderShell()
    await act(async () => { fireEvent.click(runButton(1)) })
    expect(scoring.renewLock).toHaveBeenCalled()
    expect(scoring.recordBall).toHaveBeenCalledTimes(2)
    expect(scoring.recordBall.mock.calls[1][2]).toBe(4)
    expect(screen.queryByTestId('lock-banner')).not.toBeInTheDocument()
  })

  it('on reconnect, renew refused and another holder (LOCK_HELD) → read-only with the holder', async () => {
    setOnline(false)
    await renderShell()
    scoring.renewLock.mockRejectedValueOnce(new DbError('NOT_LOCK_HOLDER'))
    scoring.acquireLock.mockRejectedValueOnce(new DbError('LOCK_HELD', 'Scoring is in progress by Jane S..'))
    queue.flushQueue.mockClear()
    setOnline(true)
    await act(async () => { window.dispatchEvent(new Event('online')) })
    expect(await screen.findByText(/You are now in read-only mode\. Now scoring: Jane S\./)).toBeInTheDocument()
    expect(queue.flushQueue).not.toHaveBeenCalled()
  })

  it('a suspended club takes no lock and disables writes', async () => {
    club.status = { state: 'suspended', graceEndsAt: null, readOnly: true }
    await renderShell()
    expect(scoring.acquireLock).not.toHaveBeenCalled()
    expect(screen.getByTestId('read-only-banner')).toHaveTextContent(READ_ONLY_HINT)
    expect(screen.getByText('Wicket').closest('button')).toBeDisabled()
  })
})

// ── Ball submission ───────────────────────────────────────────────────────────

describe('ball submission', () => {
  it('records online with a client id and the next expected sequence; the server row replaces the optimistic one', async () => {
    await renderShell()
    await act(async () => { fireEvent.click(runButton(1)) })

    expect(scoring.recordBall).toHaveBeenCalledTimes(1)
    const [, ball, expected, session] = scoring.recordBall.mock.calls[0]
    expect(ball).toEqual(expect.objectContaining({ innings_id: 'innings-1', runs_off_bat: 1, batter_id: 'mp1', bowler_id: 'mp12' }))
    expect(typeof ball.id).toBe('string')
    expect(ball).not.toHaveProperty('sequence_number')
    expect(expected).toBe(4)
    expect(session).toBe('session-1')
    expect(queue.enqueueBall).not.toHaveBeenCalled()
  })

  it('queues the ball when offline and shows the unsynced chip', async () => {
    setOnline(false)
    await renderShell()
    queue.pendingCount.mockResolvedValue(1)
    await act(async () => { fireEvent.click(runButton(2)) })

    expect(scoring.recordBall).not.toHaveBeenCalled()
    expect(queue.enqueueBall).toHaveBeenCalledWith(expect.objectContaining({
      matchId: 'match-1', inningsId: 'innings-1', expectedSequence: 4,
      ball: expect.objectContaining({ runs_off_bat: 2 }),
    }))
    expect(await screen.findByText('1 unsynced')).toBeInTheDocument()
  })

  it('queues the ball when the request fails on the network', async () => {
    scoring.recordBall.mockRejectedValueOnce(new DbError('UNKNOWN', 'TypeError: Failed to fetch'))
    await renderShell()
    await act(async () => { fireEvent.click(runButton(1)) })
    expect(queue.enqueueBall).toHaveBeenCalledWith(expect.objectContaining({ expectedSequence: 4 }))
  })

  it('records a batting-side penalty as a non-delivery ball event', async () => {
    await renderShell()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'More…' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Penalty runs' })) })
    await act(async () => { fireEvent.click(screen.getAllByRole('button').find(b => /Helmet on field/.test(b.textContent ?? ''))!) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /award/i })) })
    expect(scoring.recordBall).toHaveBeenCalledWith(fakeDb, expect.objectContaining({
      extras_type: 'penalty', extras_runs: 5, is_non_delivery: true, penalty_to_fielding: false,
    }), 4, 'session-1')
    expect(scoring.awardPenaltyRuns).not.toHaveBeenCalled()
  })

  it('awards a fielding-side penalty with award_penalty_runs', async () => {
    await renderShell()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'More…' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Penalty runs' })) })
    await act(async () => { fireEvent.click(screen.getAllByRole('button').find(b => /^Fielding/.test(b.textContent ?? ''))!) })
    await act(async () => { fireEvent.click(screen.getAllByRole('button').find(b => /Deliberate short run/.test(b.textContent ?? ''))!) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /award/i })) })
    expect(scoring.awardPenaltyRuns).toHaveBeenCalledWith(fakeDb, 'match-1', 'away', 5, expect.stringMatching(/Deliberate short run/), 'session-1')
    expect(scoring.recordBall).not.toHaveBeenCalled()
  })
})

// ── Online-only actions ───────────────────────────────────────────────────────

describe('online-only actions', () => {
  it('undo is disabled offline with an explanation', async () => {
    setOnline(false)
    await renderShell()
    const undo = screen.getByRole('button', { name: /^Undo / })
    expect(undo).toHaveAttribute('aria-disabled', 'true')
    expect(undo).toHaveAttribute('title', 'Needs a connection — reconnect and try again.')
    fireEvent.click(undo)
    expect(screen.getByText('Needs a connection — reconnect and try again.')).toBeInTheDocument()
    expect(scoring.undoLastBall).not.toHaveBeenCalled()
  })

  it('undo calls undo_last_ball online', async () => {
    scoring.undoLastBall.mockResolvedValueOnce('ball-3')
    await renderShell()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Undo / })) })
    expect(scoring.undoLastBall).toHaveBeenCalledWith(fakeDb, 'innings-1', 'session-1')
    expect(await screen.findByText(/^Undid /)).toBeInTheDocument() // a toast instead of a confirm (redesign §6.6)
  })

  it('undo waits for unsynced balls', async () => {
    queue.pendingCount.mockResolvedValue(2)
    await renderShell()
    const undo = screen.getByRole('button', { name: /^Undo / })
    expect(undo).toHaveAttribute('aria-disabled', 'true')
    expect(undo).toHaveAttribute('title', 'Sync the 2 unsynced balls first.')
    fireEvent.click(undo)
    expect(screen.getByText('Sync the 2 unsynced balls first.')).toBeInTheDocument()
    expect(scoring.undoLastBall).not.toHaveBeenCalled()
  })
})

// ── Queue needs attention ─────────────────────────────────────────────────────

describe('offline queue needs attention', () => {
  it('discard_unsynced_offers_after_innings_closed', async () => {
    queue.pendingCount.mockResolvedValue(2)
    queue.flushQueue.mockImplementationOnce(async (_db: unknown, _m: string, _s: string, hooks: FlushHooks) => {
      hooks.onError?.(new DbError('INNINGS_NOT_IN_PROGRESS'))
      return 'paused'
    })
    await renderShell()

    expect(await screen.findByText('2 unsynced')).toBeInTheDocument()
    expect(screen.getByText(/needs attention/)).toBeInTheDocument()
    expect(screen.getByText(/The unsynced balls can no longer be recorded/)).toBeInTheDocument()
    // Retrying cannot help once the innings is closed; discarding is offered.
    expect(screen.queryByRole('button', { name: /refresh & retry/i })).not.toBeInTheDocument()

    queue.pendingCount.mockResolvedValue(0)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /discard unsynced balls/i })) })
    expect(queue.clearQueue).toHaveBeenCalledWith('match-1')
    await waitFor(() => expect(screen.queryByText(/needs attention/)).not.toBeInTheDocument())
  })

  it('on SEQUENCE_CONFLICT, "Refresh & retry" refetches balls, resequences the queue and flushes again', async () => {
    queue.pendingCount.mockResolvedValue(1)
    queue.listQueued.mockResolvedValue([{
      id: 'q1', matchId: 'match-1', inningsId: 'innings-1', expectedSequence: 4, enqueuedAt: 1,
      ball: { id: 'q1', innings_id: 'innings-1', batter_id: 'mp1', non_striker_id: 'mp2', bowler_id: 'mp12', runs_off_bat: 1 },
    }])
    queue.flushQueue.mockImplementationOnce(async (_db: unknown, _m: string, _s: string, hooks: FlushHooks) => {
      hooks.onConflict(5)
      return 'paused'
    })
    cricket.getAllMatchBalls.mockResolvedValue([...BALLS, makeBall(4, 3), makeBall(5, 4)])
    await renderShell()

    expect(await screen.findByText(/needs attention/)).toBeInTheDocument()
    expect(queue.flushQueue).toHaveBeenCalledTimes(1)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /refresh & retry/i })) })

    expect(cricket.getAllMatchBalls).toHaveBeenCalledWith(fakeDb, 'match-1', 'innings-1')
    expect(queue.resequenceQueue).toHaveBeenCalledWith('match-1', 6)
    expect(queue.flushQueue).toHaveBeenCalledTimes(2)
  })
})

// ── Professional annotations ─────────────────────────────────────────────────

describe('professional annotations', () => {
  const PRO = { ...MATCH, scoring_mode: 'professional' as const }

  async function annotateShot(shot: RegExp) {
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: shot })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /save annotation/i })) })
  }

  it('a recorded ball is annotated with correct_ball', async () => {
    await renderShell(BALLS, PRO)
    await act(async () => { fireEvent.click(runButton(1)) })
    const ballId = (scoring.recordBall.mock.calls[0][1] as { id: string }).id
    await annotateShot(/^drive$/i)
    expect(scoring.correctBall).toHaveBeenCalledWith(fakeDb, ballId, expect.objectContaining({ shot_type: 'drive' }), 'session-1')
  })

  it('a queued ball carries the annotation in its payload (re-enqueued in place)', async () => {
    setOnline(false)
    await renderShell(BALLS, PRO)
    await act(async () => { fireEvent.click(runButton(1)) })
    const first = queue.enqueueBall.mock.calls[0][0] as { matchId: string; inningsId: string; ball: { id: string }; expectedSequence: number }
    queue.listQueued.mockResolvedValue([{ ...first, id: first.ball.id, enqueuedAt: 1 }])
    await annotateShot(/^cut$/i)

    expect(queue.enqueueBall).toHaveBeenCalledTimes(2)
    expect(queue.enqueueBall.mock.calls[1][0]).toEqual(expect.objectContaining({
      expectedSequence: first.expectedSequence,
      ball: expect.objectContaining({ id: first.ball.id, shot_type: 'cut' }),
    }))
    expect(scoring.correctBall).not.toHaveBeenCalled()
  })

  it('a slow annotation save never reopens the change-bowler picker in the next over', async () => {
    // Five legal balls: the next one ends the over, so the bowler prompt waits for the annotation panel.
    const fiveBalls = [0, 1, 2, 3, 4].map(i => makeBall(i + 1, i))
    let resolvePersist: (v: object) => void = () => undefined
    scoring.correctBall.mockImplementationOnce(() => new Promise(r => { resolvePersist = r }))
    // The run pad ignores taps within 400 ms of each other: step the clock between taps.
    let t = Date.now()
    const now = vi.spyOn(Date, 'now').mockImplementation(() => (t += 1000))
    onTestFinished(() => now.mockRestore())
    await renderShell(fiveBalls, PRO)

    await act(async () => { fireEvent.click(runButton(1)) })
    fireEvent.click(screen.getByRole('button', { name: /^drive$/i }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /save annotation/i })) })
    expect(scoring.correctBall).toHaveBeenCalledTimes(1) // in flight, never resolves until we say so

    // The scorer moves on (Skip, if the panel is still up) and picks the next over's bowler.
    const skip = screen.queryAllByRole('button', { name: /^skip$/i })[0]
    if (skip) await act(async () => { fireEvent.click(skip) })
    const picker = await screen.findByRole('dialog', { name: /bowl/i })
    pickPlayer(picker, 'Opp 2') // outside act: the confirm reads the tapped row's state
    await act(async () => {})
    expect(screen.queryByRole('dialog', { name: /bowl/i })).not.toBeInTheDocument()

    // First ball of the next over: its annotation panel opens.
    await act(async () => { fireEvent.click(runButton(1)) })
    expect(scoring.recordBall).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('dialog', { name: 'Annotate ball' })).toBeInTheDocument()

    // The old save finally returns.
    await act(async () => { resolvePersist({}) })
    expect(screen.queryByRole('dialog', { name: /bowl/i })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Annotate ball' })).toBeInTheDocument()
  })

  it('a late annotation save never brings back a ball undone meanwhile', async () => {
    let resolvePersist: (v: object) => void = () => undefined
    scoring.correctBall.mockImplementationOnce(() => new Promise(r => { resolvePersist = r }))
    await renderShell(BALLS, PRO)
    const header = screen.getByTestId('score-header')
    expect(header).toHaveTextContent('0.3 ov')

    await act(async () => { fireEvent.click(runButton(1)) })
    const recorded = await scoring.recordBall.mock.results[0].value as Record<string, unknown>
    expect(header).toHaveTextContent('1/0')
    expect(header).toHaveTextContent('0.4 ov')
    await annotateShot(/^drive$/i)
    expect(scoring.correctBall).toHaveBeenCalledTimes(1) // in flight

    // The scorer undoes the ball before the annotation save returns.
    scoring.undoLastBall.mockResolvedValueOnce(recorded.id as string)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Undo / })) })
    expect(scoring.undoLastBall).toHaveBeenCalledTimes(1)
    expect(header).toHaveTextContent('0/0')
    expect(header).toHaveTextContent('0.3 ov')

    // The server's corrected copy of the (now undone) ball arrives late.
    await act(async () => { resolvePersist({ ...recorded, innings_id: 'innings-1', shot_type: 'drive' }) })
    expect(header).toHaveTextContent('0/0')
    expect(header).toHaveTextContent('0.3 ov')
    expect(screen.queryAllByRole('button', { name: /one run/ })).toHaveLength(0)
  })
})

// ── Match options: overs / DLS revision ───────────────────────────────────────

describe('rain or bad light (one flow, §6.9)', () => {
  const rain = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'More…' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Rain or bad light' })) })
    return screen.getByRole('dialog', { name: 'Rain or bad light' })
  }
  const renderChase = async () => {
    await act(async () => {
      render(
        <ScorerShell match={MATCH} innings={{ ...INNINGS, innings_number: 2, batting_side: 'away', target: 151 }}
          initialBalls={BALLS.map(b => ({ ...b, batter_id: 'mp12', non_striker_id: 'mp13', bowler_id: 'mp1' }))}
          allPlayers={PLAYERS} availablePlayers={[]} />
      )
    })
  }

  it('first innings: the context line, then Shorten the innings calls revise_innings with the new overs', async () => {
    await renderShell()
    const sheet = await rain()
    expect(within(sheet).getByTestId('rain-context')).toHaveTextContent(/^TCC are \d+\/\d+ after [\d.]+ overs$/)
    fireEvent.click(within(sheet).getByRole('button', { name: /^Shorten the innings/ }))
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Overs for this innings' }), { target: { value: '15' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Shorten to 15 overs' })) })
    expect(scoring.reviseInnings).toHaveBeenCalledWith(fakeDb, 'innings-1', { overs: 15 }, 'session-1')
    expect(screen.queryByRole('dialog', { name: /Rain|Shorten/ })).toBeNull()
  })

  it('Pause changes nothing', async () => {
    await renderShell()
    const sheet = await rain()
    fireEvent.click(within(sheet).getByRole('button', { name: /^Pause, carry on later/ }))
    expect(screen.getByText(/Nothing changes: the match stays in progress/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(scoring.reviseInnings).not.toHaveBeenCalled()
    expect(scoring.abandonMatch).not.toHaveBeenCalled()
  })

  it('first innings, no more play: the match is abandoned and the finished screen shows', async () => {
    await renderShell()
    const sheet = await rain()
    fireEvent.click(within(sheet).getByRole('button', { name: /^No more play today/ }))
    expect(screen.getByTestId('rain-stop-result')).toHaveTextContent('there is no result')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Abandon match' })) })
    expect(scoring.abandonMatch).toHaveBeenCalledWith(fakeDb, 'match-1', 'Rain')
    expect(screen.getByTestId('finished-result')).toHaveTextContent('Abandoned · Rain')
  })

  it('the chase: the revised DLS target shows before saving, and is sent with the overs', async () => {
    cricket.getInningsStates.mockResolvedValueOnce([{ innings_number: 1, total_runs: 150, legal_balls: 90 }])
    await renderChase()
    const sheet = await rain()
    expect(within(sheet).getByTestId('rain-context')).toHaveTextContent(/, chasing 151$/)
    fireEvent.click(within(sheet).getByRole('button', { name: /^Shorten the innings/ }))
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Overs for the chase' }), { target: { value: '10' } })
    const expected = dlsTarget(150, 15, 10)
    expect(screen.getByTestId('rain-revised-target')).toHaveTextContent(`New target ${expected} by DLS from 10 overs`)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save the new target' })) })
    expect(scoring.reviseInnings).toHaveBeenCalledWith(fakeDb, 'innings-1', { overs: 10, target: expected, isDls: true }, 'session-1')
  })

  it('a target given by the umpires is a plain revision, not DLS (P2-37)', async () => {
    cricket.getInningsStates.mockResolvedValueOnce([{ innings_number: 1, total_runs: 150, legal_balls: 90 }])
    await renderChase()
    const sheet = await rain()
    fireEvent.click(within(sheet).getByRole('button', { name: /^Shorten the innings/ }))
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Overs for the chase' }), { target: { value: '10' } })
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Target given by the umpires (optional)' }), { target: { value: '120' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save the new target' })) })
    expect(scoring.reviseInnings).toHaveBeenLastCalledWith(fakeDb, 'innings-1', { overs: 10, target: 120, isDls: false }, 'session-1')
  })

  it('the chase, no more play after enough overs: the DLS target at the stop, the innings ends, then the review', async () => {
    cricket.getInningsStates.mockResolvedValueOnce([{ innings_number: 1, total_runs: 150, legal_balls: 120 }])
    const thirty = Array.from({ length: 30 }, (_, i) => ({ ...BALLS[0], id: `c-${i + 1}`, sequence_number: i + 1, over_number: Math.floor(i / 6),
      ball_in_over: i % 6, batter_id: 'mp12', non_striker_id: 'mp13', bowler_id: i % 12 < 6 ? 'mp1' : 'mp2', runs_off_bat: 1, extras_type: null, extras_runs: 0,
      dismissal_type: null, dismissed_player_id: null }))
    await act(async () => {
      render(
        <ScorerShell match={MATCH} innings={{ ...INNINGS, innings_number: 2, batting_side: 'away', target: 151 }}
          initialBalls={thirty} allPlayers={PLAYERS} availablePlayers={[]} />
      )
    })
    const sheet = await rain()
    fireEvent.click(within(sheet).getByRole('button', { name: /^No more play today/ }))
    const t = dlsTarget(150, 20, 5)
    expect(screen.getByTestId('rain-stop-result')).toHaveTextContent(`needed ${t - 1} to tie after 5.0 overs and have 30`)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'End the innings and review the result' })) })
    expect(scoring.reviseInnings).toHaveBeenCalledWith(fakeDb, 'innings-1', { overs: 5, target: t, isDls: true }, 'session-1')
    expect(scoring.endInnings).toHaveBeenCalledWith(fakeDb, 'innings-1', 'No more play (DLS)', 'session-1')
    expect(screen.getByRole('heading', { level: 1, name: 'Review the result' })).toBeInTheDocument()
  })

  it('the chase, no more play, too few overs for a result: abandon', async () => {
    cricket.getInningsStates.mockResolvedValueOnce([{ innings_number: 1, total_runs: 150, legal_balls: 90 }])
    await renderChase()
    const sheet = await rain()
    fireEvent.click(within(sheet).getByRole('button', { name: /^No more play today/ }))
    expect(screen.getByTestId('rain-stop-result')).toHaveTextContent('Not enough overs for a result: the chase needs 5 overs.')
  })
})

// ── Setup: short side ─────────────────────────────────────────────────────────

describe('setup', () => {
  /** Walks setup to Start Scoring: our XI short (8), opposition 11, captains/keepers, toss (us, bat), openers. */
  async function walkSetup(opts: { stopAtOpeners?: boolean; freeHitRule?: boolean; toggleFreeHit?: boolean; oppositionList?: { id: string; firstName: string; lastName: string; name: string; lastPlayed: string | null; matches: number }[] } = {}) {
    const roster = Array.from({ length: 12 }, (_, i) => ({ id: `pl${i + 1}`, first_name: 'Club', last_name: `P${i + 1}` }))
    await act(async () => {
      render(
        <ScorerShell match={{ ...MATCH, status: 'upcoming', initialTossWonBy: null, initialTossDecision: null, free_hit_on_no_ball: opts.freeHitRule ?? true }}
          innings={null} initialBalls={[]} allPlayers={[]} availablePlayers={roster} oppositionList={opts.oppositionList ?? []} />
      )
    })
    // "Ready to score?": our XI sheet: short side of 8, then captain and keeper
    fireEvent.click(screen.getByRole('button', { name: /^(Pick|Change|Review) TCC XI$/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /^Short side/ }))
    for (let i = 1; i <= 8; i++) fireEvent.click(screen.getByRole('checkbox', { name: `Club P${i}` }))
    const pickFirst = (name: string, nth: number) => {
      const sel = screen.getByRole('combobox', { name }) as HTMLSelectElement
      fireEvent.change(sel, { target: { value: sel.options[nth].value } })
    }
    pickFirst('TCC captain', 1); pickFirst('TCC keeper', 2)
    // Opposition tab: full 11 (list players ticked first, then new names)
    fireEvent.click(screen.getByRole('button', { name: /^(Pick|Change|Review) Edenvale CC XI$/ }))
    const listed = opts.oppositionList ?? []
    for (const p of listed) fireEvent.click(screen.getByRole('checkbox', { name: p.name }))
    for (let i = 1; i <= 11 - listed.length; i++) {
      if (!screen.queryByRole('textbox', { name: `First name of new player ${i}` })) fireEvent.click(screen.getByRole('button', { name: '+ Add player' }))
      fireEvent.change(screen.getByRole('textbox', { name: `First name of new player ${i}` }), { target: { value: 'Opp' } })
      fireEvent.change(screen.getByRole('textbox', { name: `Surname of new player ${i}` }), { target: { value: `${i + listed.length}` } })
    }
    pickFirst('Edenvale CC captain', 1); pickFirst('Edenvale CC keeper', 2)
    fireEvent.click(screen.getByRole('button', { name: /^Done · / }))
    // The rules row (free hit) and the toss, our side first
    expect(screen.getByText(`20 overs · free hit ${(opts.freeHitRule ?? true) ? 'on' : 'off'}`)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Change the rules' }))
    const freeHitBox = screen.getByRole('checkbox', { name: /Free hit after a no-ball/ })
    expect(freeHitBox).toHaveProperty('checked', opts.freeHitRule ?? true)
    if (opts.toggleFreeHit) fireEvent.click(freeHitBox)
    const toss = within(screen.getByRole('group', { name: 'Who won the toss?' })).getAllByRole('button')
    expect(toss.map(b => b.textContent)).toEqual(['TCC', 'Edenvale CC'])
    fireEvent.click(toss[0])
    fireEvent.click(screen.getByRole('button', { name: 'Bat' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next: openers' }))
    if (opts.stopAtOpeners) return
    // Openers: batting positions 1 and 2 are preselected; choose the bowler.
    fireEvent.click(within(screen.getByRole('group', { name: 'Opening bowler · tap one' })).getByRole('button', { name: 'Opp 1' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Start scoring/ })) })
  }

  it('a short side is sent as {short_side: true, players}; a full side as a plain array', async () => {
    await walkSetup()
    expect(scoring.setMatchFreeHit).not.toHaveBeenCalled() // the fixture's rule was kept
    expect(scoring.startMatch).toHaveBeenCalledTimes(1)
    const [, , home, away, toss, decision] = scoring.startMatch.mock.calls[0] as unknown as [unknown, string, { short_side: boolean; players: unknown[] }, unknown[], string, string]
    expect(home).toEqual(expect.objectContaining({ short_side: true }))
    expect(home.players).toHaveLength(8)
    expect(Array.isArray(away)).toBe(true)
    expect(away).toHaveLength(11)
    expect([toss, decision]).toEqual(['home', 'bat'])
  })

  it('amending after the start re-opens the team screen with captain and keeper, and Continue goes to openers', async () => {
    const roster = Array.from({ length: 11 }, (_, i) => ({ id: `p-mp${i + 1}`, first_name: 'Club', last_name: `P${i + 1}` }))
    await act(async () => {
      render(<ScorerShell match={MATCH} innings={{ ...INNINGS, status: 'in_progress' }} initialBalls={[]} allPlayers={PLAYERS}
        availablePlayers={roster} oppositionList={[]} />)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Amend XI' }))
    const shown = (name: string) => { const sel = screen.getByRole('combobox', { name }) as HTMLSelectElement; return sel.options[sel.selectedIndex].text }
    expect(screen.getByRole('heading', { level: 1, name: 'Ready to score?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^(Pick|Change|Review) Edenvale CC XI$/ }))
    expect(shown('Edenvale CC captain')).toBe('Opp 1')
    expect(shown('Edenvale CC keeper')).toBe('Opp 2')
    fireEvent.click(screen.getByRole('button', { name: /^(Pick|Change|Review) TCC XI$/ }))
    expect(shown('TCC captain')).toBe('Club P1')
    expect(shown('TCC keeper')).toBe('Club P2')
    fireEvent.click(screen.getByRole('button', { name: 'Next: openers' }))
    expect(screen.getByRole('button', { name: /Start scoring/ })).toBeInTheDocument()
  })

  it('editing the XI drops a chosen opener and bowler instead of passing their slot to someone else', async () => {
    await walkSetup({ stopAtOpeners: true })
    fireEvent.click(screen.getByRole('button', { name: /^On strike/ }))
    pickPlayer(screen.getByRole('dialog', { name: 'Choose opener' }), 'Club P3')
    fireEvent.click(within(screen.getByRole('group', { name: 'Opening bowler · tap one' })).getByRole('button', { name: 'Opp 3' }))
    expect(screen.getByRole('button', { name: 'On strike Club P3' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' })) // to "Ready to score?"
    fireEvent.click(screen.getByRole('button', { name: /^(Pick|Change|Review) TCC XI$/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Club P2' }))  // P3 now bats 2nd, P4 3rd
    fireEvent.click(screen.getByRole('checkbox', { name: 'Club P9' }))
    const keeper = screen.getByRole('combobox', { name: 'TCC keeper' }) as HTMLSelectElement // P2 was the keeper
    fireEvent.change(keeper, { target: { value: [...keeper.options].find(o => o.text === 'Club P4')!.value } })
    fireEvent.click(screen.getByRole('button', { name: 'Next: openers' }))
    expect(screen.getByRole('button', { name: 'On strike Club P1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Non-striker Club P3' })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Opening bowler · tap one' })).queryByRole('button', { pressed: true })).toBeNull()
  })

  it('a toss change leaves no opening bowler from the side now batting', async () => {
    await walkSetup({ stopAtOpeners: true })
    fireEvent.click(within(screen.getByRole('group', { name: 'Opening bowler · tap one' })).getByRole('button', { name: 'Opp 3' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bowl' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next: openers' }))
    expect(screen.getByRole('button', { name: 'On strike Opp 1' })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Opening bowler · tap one' })).queryByRole('button', { pressed: true })).toBeNull()
    expect(screen.getByRole('button', { name: /Start scoring/ })).toBeDisabled()
  })

  it('Amend XI after the start drops a chosen bowler (the XI is re-sent)', async () => {
    const roster = Array.from({ length: 11 }, (_, i) => ({ id: `p-mp${i + 1}`, first_name: 'Club', last_name: `P${i + 1}` }))
    await act(async () => {
      render(<ScorerShell match={MATCH} innings={{ ...INNINGS, status: 'in_progress' }} initialBalls={[]} allPlayers={PLAYERS}
        availablePlayers={roster} oppositionList={[]} />)
    })
    fireEvent.click(within(screen.getByRole('group', { name: 'Opening bowler · tap one' })).getByRole('button', { name: 'Opp 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Amend XI' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next: openers' }))
    expect(within(screen.getByRole('group', { name: 'Opening bowler · tap one' })).queryByRole('button', { pressed: true })).toBeNull()
  })

  it('innings 1 openers are preselected from the batting order, the bowler is not', async () => {
    const roster = Array.from({ length: 11 }, (_, i) => ({ id: `p-mp${i + 1}`, first_name: 'Club', last_name: `P${i + 1}` }))
    await act(async () => {
      render(<ScorerShell match={MATCH} innings={{ ...INNINGS, status: 'in_progress' }} initialBalls={[]} allPlayers={PLAYERS}
        availablePlayers={roster} oppositionList={[]} />)
    })
    expect(screen.getByRole('button', { name: 'On strike Club P1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Non-striker Club P2' })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Opening bowler · tap one' })).queryByRole('button', { pressed: true })).toBeNull()
    expect(screen.getByRole('button', { name: /Start scoring/ })).toBeDisabled()
  })

  it('a 12th man never appears as an opener, and amending restores them as 12th man', async () => {
    const roster = Array.from({ length: 12 }, (_, i) => ({ id: `p-mp${i + 1}`, first_name: 'Club', last_name: `P${i + 1}` }))
    const sub: MatchPlayer = { ...mp('mp99', 'home', 12), player_id: 'p-mp12', batting_position: null, is_captain: false, is_keeper: false, is_substitute: true }
    await act(async () => {
      render(<ScorerShell match={MATCH} innings={{ ...INNINGS, status: 'in_progress' }} initialBalls={[]} allPlayers={[...PLAYERS, sub]}
        availablePlayers={roster} oppositionList={[]} />)
    })
    fireEvent.click(screen.getByRole('button', { name: /^On strike/ }))
    const sheet = screen.getByRole('dialog', { name: 'Choose opener' })
    expect(within(sheet).queryByText('Club P12')).toBeNull()
    expect(within(sheet).getByText('Club P1')).toBeInTheDocument()
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Amend XI' }))
    fireEvent.click(screen.getByRole('button', { name: /^(Pick|Change|Review) TCC XI$/ }))
    const sel = screen.getByRole('combobox', { name: 'TCC 12th man' }) as HTMLSelectElement
    expect(sel.options[sel.selectedIndex].text).toBe('Club P12')
    expect(within(screen.getByTestId('xi-row-ours')).getByText('11 players')).toBeInTheDocument()
  })

  it('a player picked from the opposition list is sent with its id and name; new names by name only', async () => {
    await walkSetup({ oppositionList: [{ id: 'op1', firstName: 'Opp', lastName: '1', name: 'Opp 1', lastPlayed: '2026-11-01', matches: 1 }] })
    const away = (scoring.startMatch.mock.calls[0] as unknown[])[3] as Record<string, unknown>[]
    expect(away[0]).toEqual(expect.objectContaining({ first_name: 'Opp', last_name: '1', opposition_player_id: 'op1', batting_order: 1 }))
    expect(away[1]).toEqual(expect.objectContaining({ first_name: 'Opp', last_name: '2', batting_order: 2 }))
    expect(away[1]).not.toHaveProperty('opposition_player_id')
  })

  it('the free-hit rule starts from the fixture and a change at the toss is saved before the first innings', async () => {
    await walkSetup({ freeHitRule: false, toggleFreeHit: true })
    expect(scoring.setMatchFreeHit).toHaveBeenCalledWith(fakeDb, 'match-1', true, 'session-1')
    const order = (fn: { mock: { invocationCallOrder: number[] } }) => fn.mock.invocationCallOrder[0]
    expect(order(scoring.startMatch)).toBeLessThan(order(scoring.setMatchFreeHit))
    // …and before the openers step reloads the setup (then start_innings).
    expect(order(scoring.setMatchFreeHit)).toBeLessThan(order(scoring.getScoringSetup))
  })
})

// ── Review fixes: handover gating, end-of-innings dialog, sequence chaining ───

describe('review fixes', () => {
  it('Hand over scoring is disabled while balls are unsynced', async () => {
    queue.pendingCount.mockResolvedValue(1)
    await renderShell()
    fireEvent.click(screen.getByRole('button', { name: 'More…' }))
    const handover = screen.getByRole('button', { name: 'Hand scoring to someone else' })
    expect(handover).toBeDisabled()
    expect(handover).toHaveAttribute('title', 'Sync the 1 unsynced ball first.')
  })

  it('the end-of-innings dialog can be closed with "Not yet"', async () => {
    // 2-over match: 11 legal balls already, the 12th ends the innings.
    const balls = Array.from({ length: 11 }, (_, i) => makeBall(i + 1, i % 6, {
      over_number: Math.floor(i / 6), bowler_id: i < 6 ? 'mp12' : 'mp13',
    }))
    await act(async () => {
      render(<ScorerShell match={{ ...MATCH, overs_per_innings: 2 }} innings={INNINGS} initialBalls={balls} allPlayers={PLAYERS} availablePlayers={[]} />)
    })
    await act(async () => { fireEvent.click(runButton(0)) })
    expect(screen.getByText('Innings Over?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Not yet' }))
    expect(screen.queryByText('Innings Over?')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'End the innings' })).toBeInTheDocument()
  })

  it('expected sequence chains across queued balls (offline)', async () => {
    setOnline(false)
    // The run pad ignores taps within 400 ms of each other: step the clock between taps.
    let t = Date.now()
    const now = vi.spyOn(Date, 'now').mockImplementation(() => (t += 1000))
    onTestFinished(() => now.mockRestore())
    await renderShell()
    await act(async () => { fireEvent.click(runButton(1)) })
    await act(async () => { fireEvent.click(runButton(2)) })
    await act(async () => { fireEvent.click(runButton(0)) })
    expect(queue.enqueueBall.mock.calls.map((c) => (c[0] as { expectedSequence: number }).expectedSequence)).toEqual([4, 5, 6])
  })

  it('online but the queue is not empty: the ball is queued behind it and the queue flushes', async () => {
    await renderShell()
    queue.pendingCount.mockResolvedValue(1)
    queue.flushQueue.mockClear()
    await act(async () => { fireEvent.click(runButton(1)) })
    expect(scoring.recordBall).not.toHaveBeenCalled()
    expect(queue.enqueueBall).toHaveBeenCalledWith(expect.objectContaining({ expectedSequence: 4 }))
    expect(queue.flushQueue).toHaveBeenCalled()
  })

  it('after undo the next ball expects the undone sequence again', async () => {
    scoring.undoLastBall.mockResolvedValueOnce('ball-3')
    await renderShell()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Undo / })) })
    await act(async () => { fireEvent.click(runButton(1)) })
    expect(scoring.recordBall.mock.calls.at(-1)?.[2]).toBe(3)
  })

  it('a new innings restarts the expected sequence at 1', async () => {
    scoring.startInnings.mockResolvedValueOnce('innings-2')
    scoring.getScoringSetup.mockResolvedValue({ innings: [
      { id: 'innings-1', match_id: 'match-1', innings_number: 1, batting_side: 'home', status: 'completed', target: null, bonus_runs: 0, is_dls: false, total_overs_override: null, opening_striker_id: null, opening_non_striker_id: null, opening_bowler_id: null },
      { id: 'innings-2', match_id: 'match-1', innings_number: 2, batting_side: 'away', status: 'in_progress', target: 5, bonus_runs: 0, is_dls: false, total_overs_override: null, opening_striker_id: 'mp12', opening_non_striker_id: 'mp13', opening_bowler_id: 'mp1' },
    ], players: [] })
    await act(async () => {
      render(<ScorerShell match={{ ...MATCH, status: 'innings_break' }}
        innings={{ ...INNINGS, status: 'completed' }}
        nextInnings={{ id: 'innings-2', innings_number: 2, batting_side: 'away', status: 'pending', target: 5, bonus_runs: 0, is_dls: false }}
        initialBalls={BALLS} allPlayers={PLAYERS} availablePlayers={[]} />)
    })
    fireEvent.click(screen.getByRole('button', { name: /^Start .*'s innings$/ }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Opening bowler · tap one' })).getAllByRole('button')[0])
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Start scoring/ })) })
    await act(async () => { fireEvent.click(runButton(1)) })
    const last = scoring.recordBall.mock.calls.at(-1)!
    expect((last[1] as { innings_id: string }).innings_id).toBe('innings-2')
    expect(last[2]).toBe(1)
  })
})

// ── Innings end by side size; last man stands (P2-9, P2-20) ───────────────────

describe('short sides and last man stands', () => {
  // Home bats with 3 players; mp1 and mp3 are out, mp2 is left.
  const SHORT: MatchPlayer[] = [mp('mp1', 'home', 1), mp('mp2', 'home', 2), mp('mp3', 'home', 3),
    ...Array.from({ length: 11 }, (_, i) => mp(`mp${i + 12}`, 'away', i + 1))]
  const TWO_DOWN = [
    makeBall(1, 0, { dismissal_type: 'bowled', dismissed_player_id: 'mp1' }),
    makeBall(2, 1, { batter_id: 'mp3', dismissal_type: 'bowled', dismissed_player_id: 'mp3' }),
  ]
  async function render3(lastManStands: boolean) {
    await act(async () => {
      render(<ScorerShell match={{ ...MATCH, xi_size: 3, last_man_stands: lastManStands }} innings={INNINGS}
        initialBalls={TWO_DOWN} allPlayers={SHORT} availablePlayers={[]} />)
    })
  }

  it('without last man stands, a side of 3 is all out at 2 wickets: End Innings, no batter prompt', async () => {
    await render3(false)
    expect(screen.getByRole('button', { name: 'End the innings' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Choose next batter/ })).not.toBeInTheDocument()
  })

  it('with last man stands, the lone batter keeps scoring and keeps strike', async () => {
    await render3(true)
    expect(screen.queryByRole('button', { name: /Choose next batter/ })).not.toBeInTheDocument()
    await act(async () => { fireEvent.click(runButton(1)) })
    await waitFor(() => expect(scoring.recordBall).toHaveBeenCalledTimes(1))
    // The departed partner is the non-striker placeholder (server rule for last man stands).
    expect(scoring.recordBall.mock.calls[0][1]).toMatchObject({ batter_id: 'mp2', non_striker_id: 'mp3' })
    // A single would cross, but there is no one to cross with: mp2 faces again.
    await act(async () => { await new Promise(r => setTimeout(r, 450)) }) // past the 400ms tap debounce
    await act(async () => { fireEvent.click(runButton(0)) })
    await waitFor(() => expect(scoring.recordBall).toHaveBeenCalledTimes(2))
    expect(scoring.recordBall.mock.calls[1][1]).toMatchObject({ batter_id: 'mp2', non_striker_id: 'mp3' })
  })
})

describe('over-end bowler prompt (P2-20)', () => {
  it('does not ask for a bowler when the innings ends on the sixth ball of the last over', async () => {
    const balls = Array.from({ length: 5 }, (_, i) => makeBall(i + 1, i))
    await act(async () => {
      render(<ScorerShell match={{ ...MATCH, overs_per_innings: 1 }} innings={INNINGS} initialBalls={balls} allPlayers={PLAYERS} availablePlayers={[]} />)
    })
    await act(async () => { fireEvent.click(runButton(0)) })
    expect(screen.getByText('Innings Over?')).toBeInTheDocument()
    expect(screen.queryByText(/Choose bowler/)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Change Bowler|New Bowler|Select Bowler/i })).not.toBeInTheDocument()
  })
})

describe('new batter picker (P2-9)', () => {
  it('offers a retired-hurt batter to resume and never a substitute', async () => {
    // Side of 3: mp1 retired hurt, mp3 came in and was bowled → mp1 is the only one who can come in.
    const SHORT: MatchPlayer[] = [mp('mp1', 'home', 1), mp('mp2', 'home', 2), mp('mp3', 'home', 3), { ...mp('mp4', 'home', 4), is_substitute: true },
      ...Array.from({ length: 11 }, (_, i) => mp(`mp${i + 12}`, 'away', i + 1))]
    const balls = [
      makeBall(1, 0, { dismissal_type: 'retired_hurt', dismissed_player_id: 'mp1', is_non_delivery: true }),
      makeBall(2, 0, { batter_id: 'mp3', dismissal_type: 'bowled', dismissed_player_id: 'mp3' }),
    ]
    await act(async () => {
      render(<ScorerShell match={{ ...MATCH, xi_size: 4 }} innings={INNINGS} initialBalls={balls} allPlayers={SHORT} availablePlayers={[]} />)
    })
    // 1 wicket of a side of 3 (substitute excluded): not all out; the picker opens with mp1 only.
    const title = await screen.findByText('Next batter')
    const sheet = title.closest('[role="dialog"]') as HTMLElement
    expect(sheet.textContent).toContain('Player 1')
    expect(sheet.textContent).not.toContain('Player 4')
  })
})

describe('queued balls keep retrying (P2-7)', () => {
  it('retries the flush every 15 s while balls are waiting', async () => {
    queue.pendingCount.mockImplementation(async () => 2)
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    onTestFinished(() => { vi.useRealTimers() })
    await renderShell()
    await waitFor(() => expect(screen.getByTestId('sync-chip')).toHaveTextContent('2 unsynced'))
    const before = queue.flushQueue.mock.calls.length
    await act(async () => { vi.advanceTimersByTime(15_000) })
    expect(queue.flushQueue.mock.calls.length).toBe(before + 1)
    await act(async () => { vi.advanceTimersByTime(15_000) })
    expect(queue.flushQueue.mock.calls.length).toBe(before + 2)
  })

  it('does not poll when nothing is queued', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    onTestFinished(() => { vi.useRealTimers() })
    await renderShell()
    const before = queue.flushQueue.mock.calls.length
    await act(async () => { vi.advanceTimersByTime(45_000) })
    expect(queue.flushQueue.mock.calls.length).toBe(before)
  })
})

describe('bowler picker (P2-21)', () => {
  it('greys out a bowler who has bowled the maximum overs and never offers a substitute', async () => {
    // max 1 over each: mp12 bowled over 1, mp13 bowls over 2 → at the end of over 2 both are done.
    const balls = Array.from({ length: 12 }, (_, i) => makeBall(i + 1, i % 6, { bowler_id: i < 6 ? 'mp12' : 'mp13' }))
    const players = [...PLAYERS, { ...mp('mp30', 'away', 12), is_substitute: true }]
    await act(async () => {
      render(<ScorerShell match={{ ...MATCH, max_overs_per_bowler: 1 }} innings={INNINGS} initialBalls={balls} allPlayers={players} availablePlayers={[]} />)
    })
    const title = await screen.findByText(/who bowls next/i)
    const sheet = title.closest('[role="dialog"]') as HTMLElement
    const btn = (name: string) => [...sheet.querySelectorAll('button')].find(b => b.textContent?.includes(name))
    expect(btn('Opp 1')).toBeDisabled()               // mp12: bowled 1 over (the maximum)
    expect(btn('Opp 1')?.textContent).toContain('the maximum')
    expect(btn('Opp 2')).toBeDisabled()               // mp13: previous over
    expect(btn('Opp 3')).toBeEnabled()
    expect(btn('Opp 12')).toBeUndefined()             // substitute
  })
})

describe('undo stays reachable (P2-19)', () => {
  it('the new-batter picker offers "Undo wicket" after a wicket', async () => {
    const balls = [makeBall(1, 0), makeBall(2, 1, { dismissal_type: 'bowled', dismissed_player_id: 'mp1' })]
    await renderShell(balls)
    const title = await screen.findByText('Next batter')
    const sheet = title.closest('[role="dialog"]') as HTMLElement
    const undo = [...sheet.querySelectorAll('button')].find(b => /undo/i.test(b.textContent ?? ''))
    expect(undo).toBeDefined()
    expect(undo).toBeEnabled()
  })
})

describe('full ball correction (P2-19)', () => {
  async function openBall(balls: BallEvent[], dialogIndex: number) {
    await renderShell(balls)
    await waitFor(() => expect(scoring.acquireLock).toHaveBeenCalled())
    fireEvent.click(await screen.findByRole('button', { name: 'More…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit a ball' }))
    const sheet = screen.getByRole('dialog', { name: 'Choose a ball to correct' })
    const dots = sheet.querySelectorAll('.ball-dot.tappable')
    fireEvent.click(dots[dialogIndex])
  }

  it('an earlier ball: bowler and dismissal type corrections reach correct_ball', async () => {
    const balls = [makeBall(1, 0, { dismissal_type: 'bowled', dismissed_player_id: 'mp1' }), makeBall(2, 1, { batter_id: 'mp3' }), makeBall(3, 2, { batter_id: 'mp3' })]
    await openBall(balls, 0)
    fireEvent.change(screen.getByLabelText('Bowler'), { target: { value: 'mp13' } })
    fireEvent.change(screen.getByLabelText('Dismissal'), { target: { value: 'caught' } })
    fireEvent.change(screen.getByLabelText('Fielder'), { target: { value: 'mp14' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Correction' })) })
    await waitFor(() => expect(scoring.correctBall).toHaveBeenCalledWith(fakeDb, 'ball-1', expect.objectContaining({
      bowler_id: 'mp13', dismissal_type: 'caught', dismissed_player_id: 'mp1', fielder_id: 'mp14',
    }), 'session-1'))
  })

  it('the latest ball: adding a wicket is saved and prompts for the next batter', async () => {
    await openBall(BALLS, 2)
    // The reload after the write returns server truth: the corrected ball.
    cricket.getAllMatchBalls.mockResolvedValue([BALLS[0], BALLS[1], { ...BALLS[2], dismissal_type: 'lbw', dismissed_player_id: 'mp1' }])
    fireEvent.change(screen.getByLabelText('Dismissal'), { target: { value: 'lbw' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Correction' })) })
    await waitFor(() => expect(scoring.correctBall).toHaveBeenCalledWith(fakeDb, 'ball-3', expect.objectContaining({
      dismissal_type: 'lbw', dismissed_player_id: 'mp1',
    }), 'session-1'))
    expect(await screen.findByText('Next batter')).toBeInTheDocument()
  })
})

// ── Lock edge cases (follow-ups) ──────────────────────────────────────────────

describe('lock edge cases', () => {
  it('a replay refused as NOT_LOCK_HOLDER again right after a revive goes read-only instead of cycling', async () => {
    // renew succeeds (revive reports "held") but the server keeps refusing the replay.
    scoring.getScoringStatus.mockResolvedValue({ match_id: 'match-1', scorer_display_name: 'Jane S.', since: '' })
    queue.pendingCount.mockResolvedValue(2)
    queue.flushQueue.mockImplementation(async (_db: unknown, _m: string, _s: string, hooks: FlushHooks) => {
      hooks.onLockLost()
      return 'paused'
    })
    await renderShell()
    expect(await screen.findByText(/You are now in read-only mode\. Now scoring: Jane S\./)).toBeInTheDocument()
    // One initial flush + exactly one retry after the revive; no endless loop.
    expect(queue.flushQueue).toHaveBeenCalledTimes(2)
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    expect(queue.flushQueue).toHaveBeenCalledTimes(2)
  })

  it('a ball refused as NOT_LOCK_HOLDER twice (before and after a revive) is labelled lost, not held', async () => {
    scoring.recordBall.mockRejectedValue(new DbError('NOT_LOCK_HOLDER'))
    await renderShell()
    await act(async () => { fireEvent.click(runButton(1)) })
    expect(await screen.findAllByText(/Another scorer has taken over scoring for this match/)).not.toHaveLength(0)
    expect(runButton(2)).toBeDisabled()
    expect(queue.enqueueBall).not.toHaveBeenCalled()
  })

  it('a revive that lands after unmount releases the lock instead of leaking it', async () => {
    setOnline(false)
    const { unmount } = await renderShell()
    // The revive's renew is in flight when the page unmounts: the unmount's release queues behind it, and the
    // acquire fallback then runs AFTER that release and would re-take the lock for the 2-minute expiry.
    let refuse!: () => void
    scoring.renewLock.mockImplementationOnce(() => new Promise((_, reject) => {
      refuse = () => reject(new DbError('NOT_LOCK_HOLDER'))
    }))
    setOnline(true)
    await act(async () => { window.dispatchEvent(new Event('online')) })
    await waitFor(() => expect(scoring.renewLock).toHaveBeenCalled())
    unmount()
    await act(async () => { await Promise.resolve() })
    await act(async () => { refuse(); await new Promise(r => setTimeout(r, 30)) })
    expect(scoring.acquireLock).toHaveBeenCalledTimes(2) // initial + the revive's fallback
    const order = [...scoring.acquireLock.mock.invocationCallOrder, ...scoring.releaseLock.mock.invocationCallOrder]
    // The last lock RPC is a release (nothing holds the lock after unmount).
    expect(Math.max(...order)).toBe(Math.max(...scoring.releaseLock.mock.invocationCallOrder))
    expect(scoring.releaseLock.mock.invocationCallOrder.at(-1)!).toBeGreaterThan(scoring.acquireLock.mock.invocationCallOrder.at(-1)!)
  })

  it('unsynced balls can be discarded (after confirming) while read-only without the needs-attention flag', async () => {
    scoring.acquireLock.mockRejectedValue(new DbError('LOCK_HELD', 'Scoring is in progress by Jane S..'))
    queue.pendingCount.mockResolvedValue(2)
    await renderShell()
    const discard = await screen.findByTestId('discard-readonly')
    await act(async () => { fireEvent.click(discard) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })) })
    expect(queue.clearQueue).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByTestId('discard-readonly')) })
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Discard 2 unsynced balls?')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Discard' })) })
    expect(queue.clearQueue).toHaveBeenCalledWith('match-1')
  })
})
