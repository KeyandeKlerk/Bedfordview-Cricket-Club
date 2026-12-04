/**
 * Offline reopen (public/sw.js serves the cached scorer page): the page starts from the device snapshot when it is
 * newer than the render, keeps scoring on a device that held the lock, and a queue that waited while another scorer
 * took over is discard-only on conflict. lib/db/scoring, lib/offline/queue and lib/db/cricket are stubbed.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from 'vitest'
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react'
import ScorerShell from '../ScorerShell'
import type { BallEvent, MatchPlayer } from '@/lib/cricket/types'
import { DbError } from '@/lib/db/errors'
import { saveSnapshot, clearSnapshots } from '@/lib/offline/snapshot'
import type { FlushHooks } from '@/lib/offline/queue'
import { club, cricket, fakeDb, queue, resetScorerMocks, scoring } from './scorerMocks'
import { RUN_WORDS } from '../RunButtons'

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


const ROW = (seq: number) => makeBall(seq, seq - 1)

/** Render; `cached` = the page is the service worker's offline copy (<meta name="offline-shell">). */
async function renderAt(cached: boolean, balls: BallEvent[] = BALLS) {
  document.head.querySelectorAll('meta[name="offline-shell"]').forEach((m) => m.remove())
  if (cached) {
    const m = document.createElement('meta')
    m.name = 'offline-shell'
    m.content = location.pathname.replace(/\/$/, '')
    document.head.appendChild(m)
  }
  await act(async () => {
    render(<ScorerShell match={MATCH} innings={INNINGS} initialBalls={balls} allPlayers={PLAYERS} availablePlayers={[]} />)
  })
  await screen.findByTestId('score-header')
}

beforeEach(async () => {
  resetScorerMocks()
  setOnline(true)
  await clearSnapshots()
})

afterEach(() => {
  setOnline(true)
  vi.restoreAllMocks()
})

describe('offline reopen', () => {
  it('the offline copy starts from the device snapshot', async () => {
    const synced = [1, 2, 3, 4, 5].map(ROW).map((b, i) => (i === 4 ? { ...b, runs_off_bat: 4 } : b))
    await saveSnapshot({
      matchId: 'match-1', savedAt: 1,
      state: {
        matchStatus: 'in_progress', tossWonBy: 'home', tossDecision: 'bat', innings: INNINGS, nextInnings: null,
        matchPlayers: PLAYERS, playerNames: {}, balls: synced,
      },
    })
    await renderAt(true, [])
    expect(screen.getByTestId('score-header')).toHaveTextContent('4/0')
    expect(screen.getByTestId('score-header')).toHaveTextContent('0.5 ov')
  })

  it('a server render starts from its props', async () => {
    await saveSnapshot({
      matchId: 'match-1', savedAt: 1,
      state: {
        matchStatus: 'in_progress', tossWonBy: 'home', tossDecision: 'bat', innings: INNINGS, nextInnings: null,
        matchPlayers: PLAYERS, playerNames: {}, balls: [{ ...ROW(1), runs_off_bat: 6 }],
      },
    })
    await renderAt(false)
    expect(screen.getByTestId('score-header')).toHaveTextContent('0/0')
    expect(screen.getByTestId('score-header')).toHaveTextContent('0.3 ov')
  })

  it('no connection on a device that held the lock: keeps scoring into the queue', async () => {
    localStorage.setItem('bcc-scorer-held:match-1', '1')
    setOnline(false)
    scoring.acquireLock.mockRejectedValueOnce(new DbError('UNKNOWN', 'Failed to fetch'))
    await renderAt(false)
    expect(await screen.findByTestId('offline-note')).toBeInTheDocument()
    expect(screen.queryByTestId('lock-banner')).not.toBeInTheDocument()
    expect(runButton(1)).toBeEnabled()
  })

  it('no connection on a device that never held the lock: read-only', async () => {
    setOnline(false)
    scoring.acquireLock.mockRejectedValueOnce(new DbError('UNKNOWN', 'Failed to fetch'))
    await renderAt(false)
    expect(await screen.findByTestId('lock-banner')).toBeInTheDocument()
    expect(screen.queryByTestId('offline-note')).not.toBeInTheDocument()
  })
})

describe('queue superseded by another scorer', () => {
  function queued() {
    queue.pendingCount.mockResolvedValue(1)
    queue.listQueued.mockResolvedValue([{
      id: 'q1', matchId: 'match-1', inningsId: 'innings-1', expectedSequence: 4, enqueuedAt: 1,
      ball: { id: 'q1', innings_id: 'innings-1', batter_id: 'mp1', non_striker_id: 'mp2', bowler_id: 'mp12', runs_off_bat: 1 },
    }])
  }

  it('balls that waited while another scorer held the lock are discard-only on SEQUENCE_CONFLICT', async () => {
    queued()
    // Reconnect: the flush is refused, the revive finds Jane holding the lock.
    queue.flushQueue.mockImplementationOnce(async (_db: unknown, _m: string, _s: string, hooks: FlushHooks) => {
      hooks.onLockLost()
      return 'paused'
    })
    scoring.renewLock.mockRejectedValue(new DbError('NOT_LOCK_HOLDER', ''))
    scoring.acquireLock
      .mockResolvedValueOnce({ held: true, expires_at: '' })
      .mockRejectedValueOnce(new DbError('LOCK_HELD', 'Scoring is in progress by Jane S..'))
    await renderAt(false)
    expect(await screen.findByTestId('lock-banner')).toHaveTextContent(/Jane S\./)
    await waitFor(() => expect(localStorage.getItem('bcc-scorer-superseded:match-1')).toBe('1'))
  })

  it('the flag turns the conflict into discard-only (after a handover back)', async () => {
    queued()
    localStorage.setItem('bcc-scorer-superseded:match-1', '1')
    queue.flushQueue.mockImplementationOnce(async (_db: unknown, _m: string, _s: string, hooks: FlushHooks) => {
      hooks.onConflict(9)
      return 'paused'
    })
    await renderAt(false)
    expect(await screen.findByText(/Another scorer recorded balls for this match/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /refresh & retry/i })).not.toBeInTheDocument()

    queue.pendingCount.mockResolvedValue(0)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /discard unsynced balls/i })) })
    expect(queue.clearQueue).toHaveBeenCalledWith('match-1')
    expect(localStorage.getItem('bcc-scorer-superseded:match-1')).toBeNull()
  })

  it('without the flag a conflict still offers Refresh & retry', async () => {
    queued()
    queue.flushQueue.mockImplementationOnce(async (_db: unknown, _m: string, _s: string, hooks: FlushHooks) => {
      hooks.onConflict(9)
      return 'paused'
    })
    await renderAt(false)
    expect(await screen.findByRole('button', { name: /refresh & retry/i })).toBeInTheDocument()
  })
})
