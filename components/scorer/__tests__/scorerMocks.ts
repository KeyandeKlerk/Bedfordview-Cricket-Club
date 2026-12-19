/**
 * Shared stubs for ScorerShell tests: the scorer is pure UI over `@/lib/db/scoring` (lock + RPCs),
 * `@/lib/offline/queue` (offline replay) and `@/lib/db/cricket` (ball reads, realtime). Each test file
 * wires them with `vi.mock(path, async () => (await import('./scorerMocks')).<name>)`.
 */
import { vi } from 'vitest'
import { CLUB_OK, type ClubStatus } from '@/lib/club-status'
import type { FlushHooks, FlushResult } from '@/lib/offline/queue'

export const fakeDb = {
  auth: {
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  },
}

export const scoring = {
  getScorerSessionId: vi.fn(() => 'session-1'),
  acquireLock: vi.fn(async () => ({ held: true as const, expires_at: '' })),
  renewLock: vi.fn(async () => ({ held: true as const, expires_at: '' })),
  releaseLock: vi.fn(async () => undefined),
  releaseLockOnUnload: vi.fn(),
  requestHandover: vi.fn(async () => undefined),
  acceptHandover: vi.fn(async () => ({ held: true as const, expires_at: '' })),
  getScoringStatus: vi.fn(async () => null as null | { match_id: string; scorer_display_name: string; since: string }),
  startMatch: vi.fn(async () => undefined),
  amendMatchSetup: vi.fn(async () => undefined),
  setMatchFreeHit: vi.fn(async () => undefined),
  startInnings: vi.fn(async () => 'innings-new'),
  recordBall: vi.fn(async (_db: unknown, ball: Record<string, unknown>, expected: number, _session?: string) => ({
    ...ball, match_id: 'match-1', sequence_number: expected, over_number: 0, ball_in_over: 0, created_at: '',
  })),
  undoLastBall: vi.fn(async () => 'ball-x'),
  correctBall: vi.fn(async () => ({})),
  endInnings: vi.fn(async () => undefined),
  declareInnings: vi.fn(async () => undefined),
  completeMatch: vi.fn(async () => ({ result_text: 'BCC won by 10 runs' })),
  abandonMatch: vi.fn(async () => undefined),
  awardPenaltyRuns: vi.fn(async () => undefined),
  getScoringSetup: vi.fn(async () => ({ innings: [] as unknown[], players: [] as unknown[] })),
  myPendingHandover: vi.fn(async () => false),
  listScorers: vi.fn(async () => [] as { user_id: string; display_name: string }[]),
  reviseInnings: vi.fn(async () => undefined),
}

export const queue = {
  enqueueBall: vi.fn(async (_input: unknown) => ({ warned: false, blocked: false })),
  flushQueue: vi.fn(async (_db: unknown, _matchId: string, _sessionId: string, _hooks: FlushHooks): Promise<FlushResult> => 'done'),
  listQueued: vi.fn(async () => [] as unknown[]),
  pendingCount: vi.fn(async () => 0),
  resequenceQueue: vi.fn(async () => 0),
  clearQueue: vi.fn(async () => 0),
}

export const cricket = {
  getAllMatchBalls: vi.fn(async () => [] as unknown[]),
  getInningsStates: vi.fn(async () => [] as unknown[]),
  // The finished screen's reads (MatchFinished): refused by default, so it shows what the shell knows.
  getMatch: vi.fn(async () => { throw new Error('offline') }),
  getScorecard: vi.fn(async () => ({ innings: [], batting: [], bowling: [], players: [] })),
  subscribeMatch: vi.fn(() => () => undefined),
}

export const browser = { createBrowserDb: () => fakeDb }

export const club: { status: ClubStatus } = { status: CLUB_OK }
export const sessionProvider = {
  useClubStatus: () => club.status,
  useClub: () => ({ name: 'Test Cricket Club', shortName: 'TCC', logoUrl: null, timezone: 'Africa/Johannesburg' }),
}

/** Restore default implementations after `vi.clearAllMocks()`-style resets between tests. */
export function resetScorerMocks() {
  vi.clearAllMocks()
  club.status = CLUB_OK
  // The lock and queue keep per-match flags in localStorage (offline reopen, superseded queue).
  if (typeof localStorage !== 'undefined') localStorage.clear()
  scoring.getScorerSessionId.mockImplementation(() => 'session-1')
  scoring.acquireLock.mockImplementation(async () => ({ held: true as const, expires_at: '' }))
  scoring.renewLock.mockImplementation(async () => ({ held: true as const, expires_at: '' }))
  scoring.releaseLock.mockImplementation(async () => undefined)
  scoring.acceptHandover.mockImplementation(async () => ({ held: true as const, expires_at: '' }))
  scoring.getScoringStatus.mockImplementation(async () => null)
  scoring.myPendingHandover.mockImplementation(async () => false)
  scoring.getScoringSetup.mockImplementation(async () => ({ innings: [], players: [] }))
  scoring.recordBall.mockImplementation(async (_db: unknown, ball: Record<string, unknown>, expected: number) => ({
    ...ball, match_id: 'match-1', sequence_number: expected, over_number: 0, ball_in_over: 0, created_at: '',
  }))
  queue.enqueueBall.mockImplementation(async () => ({ warned: false, blocked: false }))
  queue.flushQueue.mockImplementation(async () => 'done')
  queue.listQueued.mockImplementation(async () => [])
  queue.pendingCount.mockImplementation(async () => 0)
  queue.clearQueue.mockImplementation(async () => 0)
  cricket.getAllMatchBalls.mockImplementation(async () => [])
  cricket.subscribeMatch.mockImplementation(() => () => undefined)
}
