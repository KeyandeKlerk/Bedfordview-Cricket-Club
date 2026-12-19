'use client'
import { sidesOursFirst } from '@/lib/cricket/match-label'
import ThemeToggle from '@/components/layout/ThemeToggle'
import DialogFrame from '@/components/ui/DialogFrame'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BallAnnotation, BallEvent, BowlingType, DismissalType, ExtrasType, InningsState, MatchPlayer, ScoringMode } from '@/lib/cricket/types'
import { allOutWickets, computeInningsState, isNaturalEnd, loneBatter, recomputeBatterSequence, type InningsRules } from '@/lib/cricket/engine'
import { deriveEffectivePositions } from '@/lib/cricket/positions'
import { detectPhase as _detectPhase, type Phase } from '@/lib/cricket/phases'
import { validateBall } from '@/lib/cricket/validators'
import { generateCommentary } from '@/lib/cricket/commentary'
import { dismissalShortText, localScorecard } from '@/lib/cricket/localScorecard'
import { dlsTarget } from '@/lib/cricket/dls'
import { createBrowserDb } from '@/lib/supabase/browser'
import { isDbError, toDbError, userMessage, type DbError } from '@/lib/db/errors'
import { getAllMatchBalls, getInningsStates, subscribeMatch } from '@/lib/db/cricket'
import {
  abandonMatch, amendMatchSetup, awardPenaltyRuns, completeMatch, correctBall as correctBallRpc, declareInnings,
  endInnings, getScoringSetup, myPendingHandover, recordBall, reviseInnings, setMatchFreeHit, startInnings, startMatch, undoLastBall as undoLastBallRpc,
  type BallPatch, type BallRow, type ScorerInnings,
} from '@/lib/db/scoring'
import { clearQueue, enqueueBall, flushQueue, listQueued, pendingCount, resequenceQueue } from '@/lib/offline/queue'
import { loadSnapshot, saveSnapshot, servedFromOfflineShell, type ScorerSnapshot } from '@/lib/offline/snapshot'
import { useOfflineShell } from './useOfflineShell'
import { useClub, useClubStatus } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { useScorerLock } from './useScorerLock'
import {
  ANNOTATION_KEYS, isNetworkError, naturalEndReason, queuedToBall, remapId, rowToBall, toBallInput, toScorerPlayer, xiFor,
} from './scorerIo'
import Link from 'next/link'
import ScorerTopBar from './ScorerTopBar'
import { chaseLine } from '@/lib/cricket/chase'
import ScorerErrorBoundary from './ScorerErrorBoundary'
import ScoringPad from './ScoringPad'
import WicketModal from './WicketModal'
import PlayerSelectModal from './PlayerSelectModal'
import { groupByOver } from './BallPickerSheet'
import UndoButton from './UndoButton'
import MatchPanel from './MatchPanel'
import ScoringLayout, { TABLET_SIDEWAYS_QUERY, type LeftTab } from './ScoringLayout'
import ScorecardPanel from './ScorecardPanel'
import InningsBreakFlow from './InningsBreakFlow'
import CorrectBallModal from './CorrectBallModal'
import BallPickerSheet from './BallPickerSheet'
import CorrectOverBowlerModal from './CorrectOverBowlerModal'
import HandoverModal from './HandoverModal'
import PenaltyModal from './PenaltyModal'
import TeamSetup from './TeamSetup'
import { splitName } from './SetupOppXi'
import { pickKey } from './pickKey'
import { bestBowling, provisionalResult, topScore } from '@/lib/cricket/inningsSummary'
import type { OppositionPlayerOption } from '@/lib/db/cricket'
import OpenersPicker, { resolveOpeners } from './OpenersPicker'
import BallAnnotationPanel from './professional/BallAnnotationPanel'

interface MatchData {
  id: string
  overs_per_innings: number
  free_hit_on_no_ball: boolean
  our_team_side: 'home' | 'away'
  opponentName?: string
  competitionName?: string
  matchDate?: string
  initialTossWonBy?: 'home' | 'away' | null
  initialTossDecision?: 'bat' | 'field' | null
  /** Effective mode: 'professional' only when the match is professional AND the club has professional_scoring. */
  scoring_mode: ScoringMode
  /** matches.status: upcoming | in_progress | innings_break | completed | abandoned | cancelled */
  status?: string
  /** Players per side (start_match requires exactly this many). */
  xi_size?: number
  /** The last batter may bat alone (all out = side size wickets instead of side size - 1). */
  last_man_stands?: boolean
  /** Overs one bowler may bowl in the innings (null = no limit); the server enforces it too. */
  max_overs_per_bowler?: number | null
  resultText?: string | null
}

interface InningsData {
  id: string
  innings_number: number
  batting_side: 'home' | 'away'
  status: string
  target: number | null
  bonus_runs: number
  is_dls: boolean
  total_overs_override?: number | null
  opening_striker_id?: string | null
  opening_non_striker_id?: string | null
  opening_bowler_id?: string | null
}

interface AvailablePlayer {
  id: string
  first_name: string
  last_name: string
  _preselected?: boolean  // true when pre-populated from coach's selections
  _position?: number      // batting position from selections
}

// Phase type is imported from lib/cricket/phases

interface Props {
  match: MatchData
  innings: InningsData | null
  /** The pending next innings (after end_innings), holding the server-set chase target. */
  nextInnings?: InningsData | null
  initialBalls: BallEvent[]
  allPlayers: MatchPlayer[]
  /** match_players.id → display name (server names; club players follow the junior display rule). */
  playerNames?: Record<string, string>
  availablePlayers: AvailablePlayer[]
  /** The opponent's player list from earlier matches (staff only); rides in the page, so the offline shell has it. */
  oppositionList?: OppositionPlayerOption[]
  /** auth user id (handover excludes self). */
  currentUserId?: string | null
}

/** The server state a page keeps on the device (lib/offline/snapshot) to reopen offline from. */
type ShellState = {
  matchStatus: string
  freeHitRule?: boolean
  tossWonBy: 'home' | 'away' | null
  tossDecision: 'bat' | 'field' | null
  innings: InningsData | null
  nextInnings: InningsData | null
  matchPlayers: MatchPlayer[]
  playerNames: Record<string, string>
  balls: BallEvent[]
}

/** Props with the snapshot's state laid over them. */
function withSnapshot(props: Props, snap: ScorerSnapshot<ShellState> | null): Props {
  if (!snap) return props
  const s = snap.state
  return {
    ...props,
    match: {
      ...props.match, status: s.matchStatus, initialTossWonBy: s.tossWonBy, initialTossDecision: s.tossDecision,
      free_hit_on_no_ball: s.freeHitRule ?? props.match.free_hit_on_no_ball,
    },
    innings: s.innings,
    nextInnings: s.nextInnings,
    initialBalls: s.balls,
    allPlayers: s.matchPlayers,
    playerNames: s.playerNames,
  }
}

const SETUP_PHASES: Phase[] = ['setup_teams', 'toss']
const OFFLINE_HINT = 'Needs a connection — reconnect and try again.'
const SUPERSEDED_HINT =
  'Another scorer recorded balls for this match while these were waiting to sync, so they cannot be added in order. Discard them and check the scorebook.'

/**
 * ⇅ Swap: the key of the last ball (or `start:<innings>` before the first ball) when the scorer swapped the strike. It applies while that is still the
 * last ball, so exactly the next ball records it; kept on the device so a reload (online or offline) keeps it.
 */
/** The swap key: the last ball's id, or `start:<innings>` before the first ball (so it never carries to the next innings). */
export function swapKeyFor(balls: readonly Pick<BallEvent, 'id'>[], inningsId: string): string {
  return balls.length > 0 ? balls[balls.length - 1].id : `start:${inningsId}`
}
const SWAP_KEY = (matchId: string) => `bcc-scorer-swap:${matchId}`
function readSwap(matchId: string): string | null {
  try { return localStorage.getItem(SWAP_KEY(matchId)) } catch { return null }
}
function writeSwap(matchId: string, key: string | null): void {
  try {
    if (key) localStorage.setItem(SWAP_KEY(matchId), key)
    else localStorage.removeItem(SWAP_KEY(matchId))
  } catch { /* storage unavailable */ }
}

const SUPERSEDED_KEY = (matchId: string) => `bcc-scorer-superseded:${matchId}`
function markSuperseded(matchId: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(SUPERSEDED_KEY(matchId), '1')
    else localStorage.removeItem(SUPERSEDED_KEY(matchId))
  } catch { /* storage unavailable */ }
}
function wasSuperseded(matchId: string): boolean {
  try { return localStorage.getItem(SUPERSEDED_KEY(matchId)) === '1' } catch { return false }
}

const bySeq = (a: BallEvent, b: BallEvent) => a.sequence_number - b.sequence_number
const maxSeq = (balls: BallEvent[]) => balls.reduce((m, b) => Math.max(m, b.sequence_number), 0)

function detectPhase(
  match: MatchData,
  matchPlayers: MatchPlayer[],
  innings: InningsData | null,
  balls: BallEvent[],
): Phase {
  if (match.status === 'completed' || match.status === 'abandoned') return 'match_complete'
  const phase = _detectPhase(matchPlayers, innings, balls.length, match.our_team_side)
  // Once start_match has run, the XIs and toss are on the server (xi_size may differ from 11): skip setup.
  if (match.status && match.status !== 'upcoming' && SETUP_PHASES.includes(phase)) {
    if (!innings) return 'select_openers'
    if (innings.status === 'completed' || innings.status === 'declared') {
      return innings.innings_number >= 2 ? 'match_complete' : 'innings_break'
    }
    return balls.length > 0 ? 'scoring' : 'select_openers'
  }
  return phase
}

function toInningsData(i: ScorerInnings): InningsData {
  return {
    id: i.id, innings_number: i.innings_number, batting_side: i.batting_side, status: i.status, target: i.target,
    bonus_runs: i.bonus_runs, is_dls: i.is_dls, total_overs_override: i.total_overs_override,
    opening_striker_id: i.opening_striker_id, opening_non_striker_id: i.opening_non_striker_id,
    opening_bowler_id: i.opening_bowler_id,
  }
}

function annotationPatch(a: BallAnnotation): BallPatch {
  const patch: Record<string, unknown> = {}
  for (const k of ANNOTATION_KEYS) if (a[k] != null) patch[k] = a[k]
  return patch as BallPatch
}

function SetupPhaseHeader({ step, title }: { step: number; title: string }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
      padding: '0 20px', borderBottom: '1px solid var(--border)',
      background: 'rgb(var(--c-bg) / 0.95)',
    }}>
      <Link href="/admin/matches" style={{
        color: 'var(--muted)', fontSize: 13, textDecoration: 'none',
        display: 'flex', alignItems: 'center', gap: 6, minHeight: 44, whiteSpace: 'nowrap', flexShrink: 0,
      }}>
        ← Matches
      </Link>
      <div style={{
        fontSize: 10, color: 'var(--dim)', letterSpacing: '0.14em', textAlign: 'right', minWidth: 0,
        fontFamily: 'var(--font-display)', fontWeight: 700,
      }}>
        STEP {step} / 3 — {title.toUpperCase()}
      </div>
    </div>
  )
}

export default function ScorerShell(props: Props) {
  const [queueCount, setQueueCount] = useState(0)
  // The offline shell's cached copy starts from the device's snapshot of the latest synced state (its props are
  // whatever the page held when it was cached); a server render starts from its props.
  // Decided after mount (the server render cannot tell), so both renders start from the same placeholder.
  const [start, setStart] = useState<Props | null>(null)
  useOfflineShell()
  useEffect(() => {
    if (!servedFromOfflineShell()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time choice of starting state after hydration
      setStart(props)
      return
    }
    let cancelled = false
    loadSnapshot<ShellState>(props.match.id)
      .then((snap) => withSnapshot(props, snap), () => props)
      .then((p) => { if (!cancelled) setStart(p) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount: the inner shell owns state from here
  }, [])

  if (!start) return <p role="status" style={{ padding: 24, color: 'var(--muted)' }}>Loading scorer…</p>
  return (
    <ScorerErrorBoundary queueCount={queueCount}>
      <ScorerShellInner {...start} queueCount={queueCount} onQueueCount={setQueueCount} />
    </ScorerErrorBoundary>
  )
}

type Attention = { message: string; canRetry: boolean }

function ScorerShellInner({
  match,
  innings: initialInnings,
  nextInnings: initialNextInnings = null,
  initialBalls,
  allPlayers: initialMatchPlayers,
  playerNames: initialPlayerNames = {},
  availablePlayers,
  oppositionList = [],
  currentUserId = null,
  queueCount,
  onQueueCount,
}: Props & { queueCount: number; onQueueCount: (n: number) => void }) {
  const [confirmDialog, confirm] = useConfirm()

  const db = useMemo(() => createBrowserDb(), [])
  const club = useClubStatus()
  const ourName = useClub().shortName
  const [matchStatus, setMatchStatus] = useState(match.status ?? 'upcoming')
  const finished = matchStatus === 'completed' || matchStatus === 'abandoned'
  // Lock lifecycle (§7.6): acquire on mount, renew every 30 s, release on pagehide/unmount.
  const lock = useScorerLock(db, match.id, !club.readOnly && !(match.status === 'completed' || match.status === 'abandoned'))
  const lockRef = useRef(lock)
  const canWrite = lock.status === 'held' && !club.readOnly && !finished
  const readOnlyReason: string | null = club.readOnly
    ? READ_ONLY_HINT
    : canWrite ? null
    : lock.status === 'acquiring' ? 'Connecting to scoring…'
    : 'Read-only — you do not hold the scoring lock for this match.'

  const [matchPlayers, setMatchPlayers] = useState<MatchPlayer[]>(initialMatchPlayers)
  const [serverNames, setServerNames] = useState<Record<string, string>>(initialPlayerNames)
  const [balls, setBalls]   = useState<BallEvent[]>(initialBalls)
  const [innings, setInnings] = useState<InningsData | null>(initialInnings)
  const [nextInnings, setNextInnings] = useState<InningsData | null>(initialNextInnings)
  const [phase, setPhase]   = useState<Phase>(() =>
    detectPhase(match, initialMatchPlayers, initialInnings, initialBalls)
  )
  const [matchStarted, setMatchStarted] = useState(!!match.status && match.status !== 'upcoming')
  const [setupDirty, setSetupDirty]     = useState(false)
  // Short sides (start_match {short_side: true}): a started match with fewer than xi_size on a side is short.
  const [shortSides, setShortSides] = useState(() => ({
    home: initialMatchPlayers.length > 0 && initialMatchPlayers.filter(p => p.side === 'home').length < (match.xi_size ?? 11),
    away: initialMatchPlayers.length > 0 && initialMatchPlayers.filter(p => p.side === 'away').length < (match.xi_size ?? 11),
  }))
  const [online, setOnline]           = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false)
  const [authWarning, setAuthWarning] = useState(false)
  const [error, setError]             = useState<string | null>(null)
  const [notice, setNotice]           = useState<string | null>(null)
  const [attention, setAttentionState] = useState<Attention | null>(null)
  const [handoverMessage, setHandoverMessage] = useState<string | null>(null)
  const [showHandover, setShowHandover] = useState(false)
  const [handoverOffered, setHandoverOffered] = useState(false)
  const [setupBusy, setSetupBusy]     = useState(false)
  const [showWicketModal, setShowWicketModal]       = useState(false)
  const [showNewBatter, setShowNewBatter]           = useState(false)
  const [showChangeBowler, setShowChangeBowler]     = useState(false)
  const [changeBowlerPending, setChangeBowlerPending] = useState(false)
  // The top bar's Scorecard button: the left column's Scorecard tab on a tablet sideways, else a full-height dialog.
  const [showScorecard, setShowScorecard] = useState(false)
  const [leftTab, setLeftTab] = useState<LeftTab>('match')
  const [matchOptionsSheet, setMatchOptionsSheet]   = useState<null | 'menu' | 'end_innings'>(null)
  const [endEarlyReason, setEndEarlyReason]               = useState('')
  const [endEarlyOtherText, setEndEarlyOtherText]         = useState('')
  const [showDeclareConfirm, setShowDeclareConfirm] = useState(false)
  const [showAbandonFlow, setShowAbandonFlow]       = useState(false)
  const [abandonReason, setAbandonReason]           = useState<string>('')
  const oversPerInnings = innings?.total_overs_override ?? match.overs_per_innings
  const [showCorrectBowler, setShowCorrectBowler]   = useState(false)
  const [showEditFormat, setShowEditFormat]         = useState(false)
  const [newOversInput, setNewOversInput]           = useState('')
  const [showReviseDlsDialog, setShowReviseDlsDialog] = useState(false)
  const [revisedTeam2Overs, setRevisedTeam2Overs]     = useState(match.overs_per_innings)
  // Revise dialog: blank = the approximate DLS target; a number = a target set by hand (umpires' sheet, league rule).
  const [manualTarget, setManualTarget]               = useState('')
  const [team1Score, setTeam1Score]                   = useState(0)
  const [team1OversAllocated, setTeam1OversAllocated] = useState(match.overs_per_innings)
  const [showInjuryBowler, setShowInjuryBowler]     = useState(false)
  const [showPenaltyModal, setShowPenaltyModal]     = useState(false)
  const [endInningsBallId, setEndInningsBallId] = useState<string | null>(null)
  // Professional scoring mode — annotation panel shown after each ball
  const [pendingAnnotationBallId, setPendingAnnotationBallId] = useState<string | null>(null)
  const [pendingAnnotationBowlerId, setPendingAnnotationBowlerId] = useState<string | null>(null)
  const [pendingAnnotationBatterId, setPendingAnnotationBatterId] = useState<string | null>(null)
  // Bowling type remembered per bowler for the duration of the match (set once on first ball)
  const [bowlerTypeMap, setBowlerTypeMap] = useState<Record<string, BowlingType>>({})
  // Batter handedness remembered per batter for the duration of the match
  const [batterHandednessMap, setBatterHandednessMap] = useState<Record<string, 'right' | 'left'>>({})
  const [correctingBall, setCorrectingBall] = useState<BallEvent | null>(null)
  const [showBallPicker, setShowBallPicker] = useState(false)
  // Pending selections: hold chosen player until the next ball is submitted
  const [pendingNewBatterId, setPendingNewBatterId] = useState<string | null>(null)
  const [pendingNewBowlerId, setPendingNewBowlerId] = useState<string | null>(null)
  const [strikeSwap, setStrikeSwap] = useState<string | null>(() => readSwap(match.id))
  useEffect(() => { writeSwap(match.id, strikeSwap) }, [match.id, strikeSwap])
  const [tossWonBy, setTossWonBy]     = useState<'home' | 'away' | null>(match.initialTossWonBy ?? null)
  const [tossDecision, setTossDecision] = useState<'bat' | 'field' | null>(match.initialTossDecision ?? null)
  // Playing condition from the fixture (competition default); the scorer may change it until the first ball.
  const [freeHitRule, setFreeHitRule] = useState(match.free_hit_on_no_ball)
  const savedFreeHitRef = useRef(match.free_hit_on_no_ball)
  const [matchResultText, setMatchResultText] = useState<string | null>(match.resultText ?? null)
  const [opener1, setOpener1]         = useState<string | null>(initialInnings?.status === 'in_progress' ? initialInnings.opening_striker_id ?? null : null)
  const [opener2, setOpener2]         = useState<string | null>(initialInnings?.status === 'in_progress' ? initialInnings.opening_non_striker_id ?? null : null)
  const [openingBowler, setOpeningBowler] = useState<string | null>(initialInnings?.status === 'in_progress' ? initialInnings.opening_bowler_id ?? null : null)

  // Highest sequence_number the server has stored for the current innings; unsynced balls (queued or in
  // flight) follow it, so the next ball's expected sequence is serverMax + unsynced + 1.
  const serverMaxRef = useRef(maxSeq(initialBalls))
  const unsyncedRef = useRef<Set<string>>(new Set())
  const inningsRef = useRef(innings)
  const attentionRef = useRef<Attention | null>(null)
  const canWriteRef = useRef(canWrite)
  // Callbacks used by timers, realtime and the queue read the latest render's values through refs.
  useEffect(() => {
    lockRef.current = lock
    inningsRef.current = innings
    canWriteRef.current = canWrite
  })
  // Annotations waiting for their ball to reach the server (applied with correct_ball after it is recorded).
  const pendingAnnotationsRef = useRef(new Map<string, BallAnnotation>())
  // Prevents double-tap and submit/undo races — checked synchronously before any async work
  const submittingRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const setupBusyRef = useRef(false)

  function setAttention(a: Attention | null) {
    attentionRef.current = a
    setAttentionState(a)
  }

  // Name resolution: match_players.id → display name
  const availableMap = new Map(
    availablePlayers.map(p => [p.id, `${p.first_name} ${p.last_name}`.trim()])
  )
  const playerNameMap = new Map(
    matchPlayers.map(p => [
      p.id,
      p.opposition_name ?? availableMap.get(p.player_id ?? '') ?? serverNames[p.id] ?? `Player ${p.batting_position ?? '?'}`,
    ])
  )
  const playerName = (id: string) => playerNameMap.get(id) ?? id

  const oppSide = match.our_team_side === 'home' ? 'away' : 'home'
  const bccPlayers = matchPlayers.filter(p => p.side === match.our_team_side)
  const oppPlayers = matchPlayers.filter(p => p.side === oppSide)
  const professional = match.scoring_mode === 'professional'

  // bonus_runs (penalty runs awarded to this side outside its deliveries) count towards the total and target (P2-23).
  const bonusRuns = innings?.bonus_runs ?? 0
  const state: InningsState = computeInningsState(balls, playerNameMap, { bonusRuns })

  // All out follows the batting side's size (short sides, substitutes excluded) and last man stands, as on the server.
  const battingSideSize = innings
    ? matchPlayers.filter(p => p.side === innings.batting_side && !p.is_substitute).length
    : 0
  const inningsRules: InningsRules = {
    sideSize: battingSideSize > 0 ? battingSideSize : undefined,
    lastManStands: match.last_man_stands ?? false,
  }
  const inningsOverFor = (s: InningsState) => innings != null && isNaturalEnd(s, oversPerInnings, innings.target, inningsRules)
  const inningsOver = inningsOverFor(state)

  const refreshPending = useCallback(async () => {
    try { onQueueCount(await pendingCount(match.id)) } catch { /* queue unavailable */ }
  }, [match.id, onQueueCount])

  /**
   * A stored row from the server replaces its optimistic copy (or is added: realtime, flush). `replaceOnly`
   * (a late correct_ball reply, e.g. an annotation save) only replaces a ball still on screen: one undone
   * meanwhile is never brought back, and the sync bookkeeping is left alone.
   */
  const applyServerRow = useCallback((row: BallRow, opts: { replaceOnly?: boolean } = {}) => {
    if (opts.replaceOnly) {
      if (row.innings_id !== inningsRef.current?.id) return
      const ball = rowToBall(row)
      setBalls(prev => (prev.some(b => b.id === row.id) ? prev.map(b => (b.id === row.id ? ball : b)) : prev))
      return
    }
    unsyncedRef.current.delete(row.id)
    if (row.innings_id !== inningsRef.current?.id) return
    serverMaxRef.current = Math.max(serverMaxRef.current, row.sequence_number)
    const ball = rowToBall(row)
    setBalls(prev => {
      const next = prev.some(b => b.id === row.id) ? prev.map(b => (b.id === row.id ? ball : b)) : [...prev, ball]
      return [...next].sort(bySeq)
    })
  }, [])

  /** Server truth for the current innings, plus this device's still-queued balls after it. */
  const reloadBalls = useCallback(async () => {
    const inn = inningsRef.current
    if (!inn) return
    const [rows, queued] = await Promise.all([getAllMatchBalls(db, match.id, inn.id), listQueued(match.id)])
    const server = rows as unknown as BallEvent[]
    const ids = new Set(server.map(b => b.id))
    const pending = queued.filter(q => q.inningsId === inn.id && !ids.has(q.id)).map(q => queuedToBall(q, match.id))
    serverMaxRef.current = maxSeq(server)
    unsyncedRef.current = new Set(pending.map(b => b.id))
    setBalls([...server, ...pending].sort(bySeq))
  }, [db, match.id])

  /**
   * A write failed and was not retried: NOT_LOCK_HOLDER means read-only only if the lock cannot be revived
   * (markLost tries renew/acquire first); everything else is shown.
   */
  const handleWriteError = useCallback((e: DbError, prefix = '') => {
    if (e.code === 'NOT_LOCK_HOLDER') {
      void lockRef.current.markLost().then((held) => {
        setError(held ? 'The scoring lock had lapsed and was renewed — please try again.' : prefix + e.message)
      })
      return
    }
    setError(prefix + e.message)
  }, [])

  /** After a ball reaches the server: apply an annotation made while it was in flight (correct_ball). */
  // `row` is the server's copy when `fromServer` (skip if it already carries the annotation: it travelled in the
  // queued payload); otherwise only the ball id is used.
  const syncAnnotation = useCallback(async (row: BallRow, fromServer = true) => {
    const ann = pendingAnnotationsRef.current.get(row.id)
    if (!ann) return
    const patch = annotationPatch(ann)
    const stored = row as unknown as Record<string, unknown>
    if (fromServer && Object.entries(patch).every(([k, v]) => stored[k] === v)) {
      pendingAnnotationsRef.current.delete(row.id)
      return
    }
    try {
      const updated = await correctBallRpc(db, row.id, patch, lockRef.current.sessionId())
      pendingAnnotationsRef.current.delete(row.id)
      applyServerRow(updated, { replaceOnly: true }) // the ball may have been undone while this was in flight
    } catch (raw) {
      const e = toDbError(raw)
      if (isNetworkError(e)) return // kept; retried after the next sync
      pendingAnnotationsRef.current.delete(row.id)
      handleWriteError(e, 'Annotation not saved: ')
    }
  }, [db, applyServerRow, handleWriteError])

  const syncPendingAnnotations = useCallback(async () => {
    for (const ballId of [...pendingAnnotationsRef.current.keys()]) {
      if (unsyncedRef.current.has(ballId)) continue
      await syncAnnotation({ id: ballId } as BallRow, false)
    }
  }, [syncAnnotation])
  const syncPendingAnnotationsRef = useRef(syncPendingAnnotations)
  useEffect(() => { syncPendingAnnotationsRef.current = syncPendingAnnotations }, [syncPendingAnnotations])

  // Lets the flush's own lock-lost hook start a fresh flush once the lock is revived.
  const reflushRef = useRef<() => void>(() => undefined)
  // One-shot: a flush refused as NOT_LOCK_HOLDER right after a successful revive (renew failing on something other
  // than NOT_LOCK_HOLDER makes revive report "held") goes read-only instead of cycling flush ↔ revive.
  const revivedForFlushRef = useRef(false)

  /**
   * Replays this match's queued balls (lib/offline/queue): never while read-only (lock not held, club
   * suspended) or while the queue needs attention. NOT_LOCK_HOLDER stops it and drops to read-only.
   */
  const flush = useCallback(() => {
    if (!canWriteRef.current || attentionRef.current) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    void flushQueue(db, match.id, lockRef.current.sessionId(), {
      key: 'scorer-shell',
      onRecorded: (row) => { revivedForFlushRef.current = false; applyServerRow(row); void syncAnnotation(row) },
      // After another session scored this match while these balls waited, appending them would put deliveries out of
      // order (and likely twice): discard only.
      onConflict: () => setAttention(wasSuperseded(match.id)
        ? { message: SUPERSEDED_HINT, canRetry: false }
        : { message: 'The scorebook on the server changed while balls were waiting to sync.', canRetry: true }),
      // NOT_LOCK_HOLDER: revive the lock (e.g. after a long outage) and carry on; read-only only if that fails.
      onLockLost: () => {
        if (revivedForFlushRef.current) {
          revivedForFlushRef.current = false
          lockRef.current.declareLost()
          return
        }
        void lockRef.current.markLost().then((held) => {
          if (held) { revivedForFlushRef.current = true; reflushRef.current() }
        })
      },
      onError: (e) => {
        if (isNetworkError(e)) return // still offline in practice: the balls stay queued
        const closed = e.code === 'INNINGS_NOT_IN_PROGRESS' || e.code === 'MATCH_COMPLETED' || e.code === 'NOT_FOUND'
        setAttention({
          message: closed ? `${e.message} The unsynced balls can no longer be recorded.` : e.message,
          canRetry: !closed,
        })
      },
    }).then((result) => {
      if (result === 'done') {
        revivedForFlushRef.current = false
        markSuperseded(match.id, false) // the queue drained in order
        void syncPendingAnnotationsRef.current()
      }
    }).catch(() => undefined).finally(() => void refreshPending())
  }, [db, match.id, applyServerRow, syncAnnotation, refreshPending])
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
    reflushRef.current = flush
  }, [flush])

  // Read-only because someone else holds the lock: watch for a handover offered to this user.
  useEffect(() => {
    if (lock.status !== 'held_by_other' && lock.status !== 'lost') return
    let cancelled = false
    const check = () => {
      myPendingHandover(db, match.id)
        .then((offered) => { if (!cancelled) setHandoverOffered(offered) })
        .catch(() => undefined)
    }
    check()
    const timer = setInterval(check, 10_000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [lock.status, db, match.id])

  // Online/offline: flush when the connection returns.
  useEffect(() => {
    // After an outage the heartbeat may be over 2 minutes old: renew first (it revives an expired lock nobody took),
    // so the replay is not refused as NOT_LOCK_HOLDER.
    const go  = async () => {
      setOnline(true)
      if (lockRef.current.status === 'held' && !(await lockRef.current.revive())) return
      flushRef.current()
    }
    const off = () => setOnline(false)
    window.addEventListener('online',  go)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', go); window.removeEventListener('offline', off) }
  }, [])

  // Flush on mount, as soon as the lock is ours.
  useEffect(() => {
    if (lock.status === 'held') flushRef.current()
  }, [lock.status])

  // While balls are waiting, keep retrying (P2-7): a flaky network may never fire 'online', and a phone
  // returning from the background should sync straight away. A call during a running flush joins it.
  useEffect(() => {
    if (queueCount === 0 || lock.status !== 'held') return
    const retry = () => { if (document.visibilityState === 'visible') flushRef.current() }
    const timer = setInterval(retry, 15_000)
    document.addEventListener('visibilitychange', retry)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', retry) }
  }, [queueCount, lock.status])

  // Auth check
  useEffect(() => {
    const { data: { subscription } } = db.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') setAuthWarning(true)
      else setAuthWarning(false)
    })
    return () => subscription.unsubscribe()
  }, [db])

  // Realtime: ball inserts/updates/deletes for the current innings (other devices, flush replays); a 15 s
  // poll takes over when the channel fails.
  useEffect(() => {
    if (!innings?.id) return
    const inningsId = innings.id
    let poll: ReturnType<typeof setInterval> | null = null
    const unsubscribe = subscribeMatch(db, match.id, (change) => {
      if (change.table !== 'ball_events') return
      if (change.eventType === 'DELETE') {
        const id = (change.old as { id?: string } | null)?.id
        if (!id || unsyncedRef.current.has(id)) return
        setBalls(prev => {
          const next = prev.filter(b => b.id !== id)
          serverMaxRef.current = maxSeq(next.filter(b => !unsyncedRef.current.has(b.id)))
          return next
        })
        return
      }
      const row = change.new as BallRow | null
      if (row?.innings_id === inningsId) applyServerRow(row)
    }, (status) => {
      if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !poll) {
        poll = setInterval(() => { void reloadBalls().catch(() => undefined) }, 15000)
      }
    })
    return () => {
      unsubscribe()
      if (poll) clearInterval(poll)
    }
  }, [db, match.id, innings?.id, applyServerRow, reloadBalls])

  // Queued balls from an earlier visit: show them (after the server's) and count them.
  useEffect(() => {
    void (async () => {
      try {
        const inn = inningsRef.current
        const queued = await listQueued(match.id)
        if (inn) {
          const pending = queued.filter(q => q.inningsId === inn.id).map(q => queuedToBall(q, match.id))
          if (pending.length) {
            setBalls(prev => {
              const have = new Set(prev.map(b => b.id))
              const add = pending.filter(b => !have.has(b.id))
              for (const b of add) unsyncedRef.current.add(b.id)
              return add.length ? [...prev, ...add].sort(bySeq) : prev
            })
          }
        }
      } catch { /* queue unavailable */ }
      await refreshPending()
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Balls waiting while another session holds the lock: remember it (survives reloads and a handover back) so a
  // later SEQUENCE_CONFLICT offers discard only. Cleared when the queue drains or is discarded.
  useEffect(() => {
    if (queueCount > 0 && (lock.status === 'lost' || lock.status === 'held_by_other')) markSuperseded(match.id, true)
  }, [queueCount, lock.status, match.id])

  // Keep the server state on the device (lib/offline/snapshot) so this page can be reopened offline from the offline
  // shell's cached copy. Unsynced balls stay out: the offline queue holds them.
  useEffect(() => {
    const state: ShellState = {
      matchStatus, freeHitRule: savedFreeHitRef.current, tossWonBy, tossDecision, innings, nextInnings, matchPlayers,
      playerNames: serverNames, balls: balls.filter(b => !unsyncedRef.current.has(b.id)),
    }
    void saveSnapshot<ShellState>({ matchId: match.id, savedAt: Date.now(), state }).catch(() => undefined)
  }, [match.id, matchStatus, tossWonBy, tossDecision, innings, nextInnings, matchPlayers, serverNames, balls])

  // Over boundary → prompt new bowler (must be before any early returns)
  // In professional mode, defer until annotation panel is dismissed
  const prevLegalBalls = useRef(state.legalBalls)
  useEffect(() => {
    // Not on the innings' final ball (P2-20): there is no next over to bowl.
    if (state.legalBalls > 0 && state.legalBalls % 6 === 0 && state.legalBalls !== prevLegalBalls.current && !inningsOver) {
      if (match.scoring_mode === 'professional') {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- over-boundary prompt fires on a transition tracked via prev ref; no render-derived equivalent
        setChangeBowlerPending(true)
      } else {
        setShowChangeBowler(true)
      }
    }
    prevLegalBalls.current = state.legalBalls
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the ball count; inningsOver is read at that moment
  }, [state.legalBalls, match.scoring_mode])

  // Wicket → prompt new batter (must be before any early returns)
  // Don't prompt if the innings is already naturally over (saves no purpose and blocks UI)
  const prevWickets = useRef(state.wickets)
  useEffect(() => {
    if (state.wickets > prevWickets.current && !inningsOver && !loneBatter(state, inningsRules)) setShowNewBatter(true)
    prevWickets.current = state.wickets
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally keyed on wickets only; other values are read at the moment a wicket falls
  }, [state.wickets])

  // Reload recovery: prevWickets/prevLegalBalls refs start at the current values, so the
  // effects above never fire on reload even if a wicket was the last ball or an over just
  // ended. Re-derive positions from initialBalls (all pending state is null on mount) and
  // auto-show the picker if needed.
  useEffect(() => {
    const s = computeInningsState(initialBalls, new Map())
    const pos = deriveEffectivePositions({
      state: s,
      ballCount: initialBalls.length,
      pendingNewBatterId: null,
      pendingNewBowlerId: null,
      opener1: null,
      opener2: null,
      openingBowler: null,
      inningsOver: inningsOverFor(s),
      loneBatter: loneBatter(s, inningsRules),
    })
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reload recovery runs once on mount from initialBalls
    if (pos.needsNewBatter) setShowNewBatter(true)
    if (pos.needsNewBowler) setShowChangeBowler(true)
    // The innings had already reached its natural end (target met, all out, overs up): offer the same
    // "Innings Over? / Match Over?" choice as when the last ball is scored live, not just a bare button.
    if (initialBalls.length > 0 && innings?.status === 'in_progress' && inningsOverFor(s)) {
      setEndInningsBallId(initialBalls[initialBalls.length - 1].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // mount-only — captures initialBalls from the first render's closure

  /** An online-only write (setup, undo, correct, end, complete, penalty to fielding side). */
  async function runWrite<T>(fn: () => Promise<T>, prefix = ''): Promise<{ ok: true; value: T } | { ok: false; message: string }> {
    if (!canWriteRef.current) {
      const message = readOnlyReason ?? 'Read-only.'
      setError(message)
      return { ok: false, message }
    }
    if (!online) { setError(OFFLINE_HINT); return { ok: false, message: OFFLINE_HINT } }
    try {
      return { ok: true, value: await fn() }
    } catch (raw) {
      let e = toDbError(raw)
      // A lapsed lock (long pause / outage) is revived and the write retried once.
      if (e.code === 'NOT_LOCK_HOLDER' && (await lockRef.current.markLost())) {
        try {
          return { ok: true, value: await fn() }
        } catch (again) {
          e = toDbError(again)
        }
      }
      if (e.code === 'NOT_LOCK_HOLDER') {
        // markLost already went read-only, or revived a lock the server still refuses: then say so honestly.
        if (lockRef.current.status === 'held') lockRef.current.declareLost()
        setError(prefix + e.message)
      }
      else handleWriteError(e, prefix)
      return { ok: false, message: prefix + e.message }
    }
  }

  async function refreshAndRetry() {
    try {
      const queued = await listQueued(match.id)
      if (queued.length) {
        const rows = await getAllMatchBalls(db, match.id, queued[0].inningsId)
        await resequenceQueue(match.id, maxSeq(rows as unknown as BallEvent[]) + 1)
      }
      setAttention(null)
      await reloadBalls()
      flush()
    } catch (raw) {
      setError(toDbError(raw).message)
    }
  }

  async function discardUnsynced() {
    try {
      await clearQueue(match.id)
    } catch (raw) {
      setError(toDbError(raw).message)
      return
    }
    const dropped = unsyncedRef.current
    for (const id of dropped) pendingAnnotationsRef.current.delete(id)
    setBalls(prev => prev.filter(b => !dropped.has(b.id)))
    unsyncedRef.current = new Set()
    markSuperseded(match.id, false)
    setAttention(null)
    await refreshPending()
  }

  async function acceptHandoverClick() {
    setHandoverMessage(null)
    const r = await lock.acceptHandover()
    if (r.ok) window.location.reload() // another scorer wrote in the meantime: start from the server's state
    else setHandoverMessage(r.message ?? null)
  }

  async function retryLock() {
    setHandoverMessage(null)
    if (await lock.acquire()) window.location.reload()
  }

  /**
   * Lock / club / queue status strip (shared by every phase). `scoring`: the scoring screen, which always says when
   * it is offline. Offline, the offline notice, the unsynced count and the "reopened offline" note share one line,
   * so the banners stay short enough for the match panel to fit above the pad on an iPhone SE.
   */
  function statusBanners(scoring = false) {
    const lockBanner = club.readOnly ? (
      <div data-testid="read-only-banner" style={{ background: 'rgb(var(--c-yellow-2) / 0.1)', borderBottom: '1px solid var(--gold)', padding: '10px 20px', textAlign: 'center', fontSize: 13, color: 'var(--gold)' }}>
        {READ_ONLY_HINT}
      </div>
    ) : (lock.status === 'held_by_other' || lock.status === 'lost' || lock.status === 'error') ? (
      <div data-testid="lock-banner" style={{ background: 'rgb(var(--c-red-brick) / 0.12)', borderBottom: '1px solid var(--red)', padding: '10px 20px', textAlign: 'center', fontSize: 13, color: 'var(--text)' }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>
          {lock.self
            ? 'You are scoring this match in another tab or on another device. You are viewing it read-only here.'
            : lock.status === 'held_by_other'
            ? `${lock.holder ?? 'Another scorer'} is scoring this match. You are viewing it read-only.`
            : lock.status === 'lost'
            ? `${userMessage('NOT_LOCK_HOLDER')}${lock.holder ? ` Now scoring: ${lock.holder}.` : ''}`
            : lock.message ?? 'Could not take the scoring lock.'}
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          {lock.status !== 'error' && handoverOffered && (
            <button className="btn btn-primary" style={{ fontSize: 13, minHeight: 44 }} onClick={() => void acceptHandoverClick()}>
              Accept handover
            </button>
          )}
          <button className="btn btn-ghost" style={{ fontSize: 13, minHeight: 44 }} onClick={() => void retryLock()}>
            Try again
          </button>
        </div>
        {lock.status !== 'error' && !handoverOffered && lock.self && (
          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--muted)' }}>
            Carry on there, or close it and Try again. A tab that closed without signing off frees the match within 2 minutes.
          </div>
        )}
        {lock.status !== 'error' && !handoverOffered && !lock.self && (
          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--muted)' }}>
            To take over, ask {lock.holder ?? 'the current scorer'} to hand scoring over to you (Match options → Hand over scoring). An Accept button appears here when they do.
          </div>
        )}
        {handoverMessage && <div style={{ marginTop: 6, fontSize: 12, color: 'var(--muted)' }}>{handoverMessage}</div>}
      </div>
    ) : null

    const chip = (queueCount > 0 || attention) ? (
      <div data-testid="sync-chip" style={{ background: attention ? 'rgb(var(--c-red-brick) / 0.12)' : 'rgb(var(--c-yellow-2) / 0.1)', borderBottom: `1px solid ${attention ? 'var(--red)' : 'var(--gold)'}`, padding: '8px 20px', textAlign: 'center', fontSize: 13, color: attention ? 'var(--text)' : 'var(--gold)', fontWeight: 600 }}>
        <span>{queueCount} unsynced</span>
        {attention && <span style={{ color: 'var(--red)' }}> · needs attention</span>}
        {!attention && queueCount > 0 && (lock.status === 'lost' || lock.status === 'held_by_other') && (
          <button
            data-testid="discard-readonly"
            onClick={async () => {
              const ok = await confirm({
                message: `Discard ${queueCount} unsynced ball${queueCount === 1 ? '' : 's'}? They will never be recorded, and another scorer holds this match.`,
                confirmLabel: 'Discard', danger: true,
              })
              if (ok) void discardUnsynced()
            }}
            style={{ marginLeft: 10, background: 'none', border: '1px solid var(--red)', borderRadius: 6, color: 'var(--red)', fontSize: 12, padding: '2px 8px', minHeight: 44, cursor: 'pointer' }}
          >
            Discard unsynced balls
          </button>
        )}
        {!attention && online && canWrite && (
          <button onClick={() => flush()} style={{ marginLeft: 10, background: 'none', border: '1px solid var(--gold)', borderRadius: 6, color: 'var(--gold)', fontSize: 12, padding: '2px 8px', minHeight: 44, cursor: 'pointer' }}>
            Sync now
          </button>
        )}
        {attention && (
          <div style={{ marginTop: 6, fontWeight: 400 }}>
            <div style={{ marginBottom: 6 }}>{attention.message}</div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              {attention.canRetry && (
                <button className="btn btn-ghost" style={{ fontSize: 13, minHeight: 44 }} disabled={!canWrite || !online} onClick={() => void refreshAndRetry()}>
                  Refresh &amp; retry
                </button>
              )}
              <button className="btn btn-ghost" style={{ fontSize: 13, minHeight: 44, color: 'var(--red)' }} onClick={() => void discardUnsynced()}>
                Discard unsynced balls
              </button>
            </div>
          </div>
        )}
      </div>
    ) : null

    // Reopened with no connection: scoring carries on here and syncs (and re-confirms the lock) on reconnect.
    const unconfirmed = !club.readOnly && lock.status === 'held' && lock.unconfirmed
    // One line while offline, unless the chip has actions to offer (the queue needs attention, or another scorer
    // holds the match and the unsynced balls can only be discarded): then the full chip shows.
    const chipHasActions = !!attention || lock.status === 'lost' || lock.status === 'held_by_other'
    const offlineLine = !online && !chipHasActions && (scoring || queueCount > 0 || unconfirmed) ? (
      <div data-testid="offline-banner" role="status" style={{ background: 'rgb(var(--c-red-brick) / 0.15)', borderBottom: '1px solid var(--red)', padding: '8px 16px', textAlign: 'center', fontSize: 13, color: 'var(--red)', fontWeight: 600, letterSpacing: '0.02em' }}>
        OFFLINE
        {queueCount > 0 && <> · <span data-testid="sync-chip">{queueCount} unsynced</span></>}
        {' · '}
        {unconfirmed
          ? <span data-testid="offline-note">keep scoring, it syncs later</span>
          : 'saved on this device'}
      </div>
    ) : null
    const offlineNote = !offlineLine && unconfirmed ? (
      <div data-testid="offline-note" role="status" style={{ background: 'rgb(var(--c-sky) / 0.1)', borderBottom: '1px solid var(--sky, rgb(var(--c-sky)))', padding: '8px 20px', textAlign: 'center', fontSize: 13, color: 'var(--text)' }}>
        Offline — keep scoring. Balls are saved on this device and sync when the connection returns.
      </div>
    ) : null

    // Above the scorer's modals (z-index 1000), so the lock and sync actions stay reachable while one is open.
    const queueChip = offlineLine ? null : chip
    return (lockBanner || offlineLine || offlineNote || queueChip)
      ? <div data-testid="status-banners" style={{ position: 'relative', zIndex: 1050 }}>{lockBanner}{offlineLine}{offlineNote}{queueChip}{confirmDialog}</div>
      : null
  }

  /** Read-only stand-in for the setup steps (another scorer holds the lock, or the club is suspended). */
  function readOnlySetup(step: number, title: string) {
    return (
      <div style={{ minHeight: '100vh' }}>
        {statusBanners()}
        <SetupPhaseHeader step={step} title={title} />
        <div style={{ maxWidth: 500, margin: '0 auto', padding: '32px 20px', color: 'var(--muted)', textAlign: 'center' }}>
          {readOnlyReason ?? 'Read-only.'}
        </div>
      </div>
    )
  }

  // ── PHASE: setup_teams ────────────────────────────────────────
  if (phase === 'setup_teams') {
    // Stays mounted while write access comes and goes (lock lost and regained), so nothing entered is lost.
    const inOrder = (ps: MatchPlayer[]) => [...ps].sort((a, b) => (a.batting_position ?? 99) - (b.batting_position ?? 99))
    const flag = (ps: MatchPlayer[], f: 'is_captain' | 'is_keeper' | 'is_substitute') => { const p = ps.find(x => x[f]); return p ? pickKey(p) : undefined }
    return (
      <div style={{ minHeight: '100vh' }}>
        {statusBanners()}
        <SetupPhaseHeader step={1} title="Teams" />
        <TeamSetup
          matchId={match.id}
          ourSide={match.our_team_side}
          ourName={ourName}
          oppName={match.opponentName ?? 'Opposition'}
          xiSize={match.xi_size ?? 11}
          availablePlayers={availablePlayers}
          initialOurIds={inOrder(bccPlayers).map(p => p.player_id).filter((id): id is string => !!id)}
          oppositionList={oppositionList}
          initialOppPicks={inOrder(oppPlayers).map(p => ({
            opposition_player_id: p.opposition_player_id ?? null,
            ...(p.opposition_first_name && p.opposition_last_name
              ? { firstName: p.opposition_first_name, lastName: p.opposition_last_name }
              : splitName(p.opposition_name ?? '')),
          }))}
          initialShortSides={shortSides}
          readOnly={!canWrite}
          readOnlyReason={readOnlyReason ?? 'Read-only.'}
          initialFlags={{
            captain: { [match.our_team_side]: flag(bccPlayers, 'is_captain'), [oppSide]: flag(oppPlayers, 'is_captain') },
            keeper: { [match.our_team_side]: flag(bccPlayers, 'is_keeper'), [oppSide]: flag(oppPlayers, 'is_keeper') },
            twelfth: { [match.our_team_side]: flag(bccPlayers, 'is_substitute'), [oppSide]: flag(oppPlayers, 'is_substitute') },
          }}
          onComplete={(players, short) => {
            setShortSides(short)
            setMatchPlayers(players)
            // Draft ids are slots in the batting order, not people: a pick made before the XI changed could now name
            // someone else. Start again from the batting order (the bowler is chosen again).
            setOpener1(null); setOpener2(null); setOpeningBowler(null)
            setSetupDirty(true)
            setPhase(matchStarted ? 'select_openers' : 'toss')
          }}
        />
      </div>
    )
  }

  // ── PHASE: toss ───────────────────────────────────────────────
  if (phase === 'toss') {
    if (!canWrite) return readOnlySetup(2, 'Toss')
    return (
      <div style={{ minHeight: '100vh' }}>
        {statusBanners()}
        <SetupPhaseHeader step={2} title="Toss" />
      <div style={{ maxWidth: 500, margin: '0 auto', padding: '32px 20px 40px' }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 900, textTransform: 'uppercase', marginBottom: 24 }}>Toss</h2>

        {matchStarted && (
          <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>The toss was recorded when the match started and cannot be changed.</p>
        )}

        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 12, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>Toss won by</div>
          <div style={{ display: 'flex', gap: 10 }}>
            {sidesOursFirst(match.our_team_side).map(side => (
              <button key={side} className={tossWonBy === side ? 'btn btn-primary' : 'btn btn-ghost'} disabled={matchStarted}
                onClick={() => setTossWonBy(side)} style={{ flex: 1, justifyContent: 'center', minHeight: 52, fontSize: 15 }}>
                {side === match.our_team_side ? `${ourName} (us)` : 'Opposition'}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 32 }}>
          <div style={{ fontSize: 12, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>Elected to</div>
          <div style={{ display: 'flex', gap: 10 }}>
            {(['bat', 'field'] as const).map(dec => (
              <button key={dec} className={tossDecision === dec ? 'btn btn-primary' : 'btn btn-ghost'} disabled={matchStarted}
                onClick={() => setTossDecision(dec)} style={{ flex: 1, justifyContent: 'center', minHeight: 52, fontSize: 15, textTransform: 'capitalize' }}>
                {dec}
              </button>
            ))}
          </div>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, marginBottom: 20, minHeight: 44, cursor: 'pointer' }}>
          <input type="checkbox" checked={freeHitRule} onChange={e => setFreeHitRule(e.target.checked)} />
          Free hit after no-ball
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>(from the fixture; can change until the first ball)</span>
        </label>

        {/* Summary pill — confirms the selection before proceeding */}
        {tossWonBy && tossDecision && (
          <div style={{ background: 'rgb(var(--c-blue-mid) / 0.08)', border: '1px solid rgb(var(--c-blue-mid) / 0.25)', borderRadius: 8, padding: '10px 14px', marginBottom: 20, fontSize: 14, color: 'var(--text)' }}>
            {tossWonBy === match.our_team_side ? ourName : 'Opposition'} won the toss and elected to <strong>{tossDecision}</strong>.
          </div>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-ghost"
            style={{ padding: '14px 20px', fontSize: 15, minHeight: 50 }}
            onClick={() => setPhase('setup_teams')}>
            ← Back
          </button>
          <button className="btn btn-primary" disabled={!tossWonBy || !tossDecision}
            style={{ flex: 1, justifyContent: 'center', padding: 14, fontSize: 16, minHeight: 50 }}
            onClick={() => setPhase('select_openers')}>
            Continue →
          </button>
        </div>
      </div>
      </div>
    )
  }

  /**
   * Final setup confirm: start_match (XI + toss) — or amend_match_setup when the XI was edited after the match
   * started (before its first ball) — then start_innings with the openers.
   */
  async function confirmOpeners(battingSide: 'home' | 'away', opener1: string | null, opener2: string | null, openingBowler: string | null) {
    if (setupBusyRef.current || !opener1 || !opener2 || !openingBowler) return
    setupBusyRef.current = true
    setSetupBusy(true)
    setError(null)
    try {
      let current = innings?.status === 'in_progress' ? innings : null
      if (!matchStarted || setupDirty) {
        const home = xiFor(matchPlayers, 'home', shortSides.home)
        const away = xiFor(matchPlayers, 'away', shortSides.away)
        const r = await runWrite(() => matchStarted
          ? amendMatchSetup(db, match.id, home, away)
          : startMatch(db, match.id, home, away, tossWonBy!, tossDecision!))
        if (!r.ok) return
        if (matchStarted) current = null // amend_match_setup clears a started innings (no balls yet)
        setMatchStarted(true)
        setSetupDirty(false)
        setMatchStatus('in_progress')
      }
      if (freeHitRule !== savedFreeHitRef.current) {
        const rule = freeHitRule
        const r = await runWrite(() => setMatchFreeHit(db, match.id, rule, lock.sessionId()))
        if (!r.ok) return
        savedFreeHitRef.current = rule
      }
      const setup = await getScoringSetup(db, match.id)
      const fresh = setup.players.map(toScorerPlayer)
      const striker = remapId(opener1, matchPlayers, fresh)
      const nonStriker = remapId(opener2, matchPlayers, fresh)
      const bowler = remapId(openingBowler, matchPlayers, fresh)
      setMatchPlayers(fresh)
      setServerNames(Object.fromEntries(setup.players.map(p => [p.id, p.name])))
      setOpener1(striker); setOpener2(nonStriker); setOpeningBowler(bowler)
      if (!striker || !nonStriker || !bowler) { setError('Choose the openers and bowler again.'); return }
      const inningsNo = current?.innings_number ?? 1
      const r = await runWrite(() => startInnings(db, match.id, inningsNo, striker, nonStriker, bowler))
      if (!r.ok) return
      const row = (await getScoringSetup(db, match.id)).innings.find(i => i.id === r.value)
      setInnings(row ? toInningsData(row) : {
        id: r.value, innings_number: inningsNo, batting_side: battingSide, status: 'in_progress', target: null, bonus_runs: 0, is_dls: false,
      })
      serverMaxRef.current = 0
      unsyncedRef.current = new Set()
      setPhase('scoring')
    } catch (raw) {
      setError(toDbError(raw).message)
    } finally {
      setupBusyRef.current = false
      setSetupBusy(false)
    }
  }

  // ── PHASE: select_openers ─────────────────────────────────────
  if (phase === 'select_openers') {
    if (!canWrite) return readOnlySetup(3, 'Select Openers')
    // Use innings.batting_side from DB when available (handles page reload correctly).
    // Fall back to toss calculation only when creating innings 1 fresh.
    const battingSide: 'home' | 'away' = innings?.batting_side
      ?? (tossDecision === 'bat' ? (tossWonBy ?? match.our_team_side)
         : (tossWonBy === 'home' ? 'away' : 'home'))
    // The 12th man (substitute) never bats or bowls.
    const batters = matchPlayers.filter(p => p.side === battingSide && !p.is_substitute)
    const bowlers = matchPlayers.filter(p => p.side !== battingSide && !p.is_substitute)
    // The XI can be amended until the first ball of the match (amend_match_setup).
    const canGoBack = !innings || innings.innings_number === 1
    // Batting positions 1 and 2 open unless the scorer changes them (a player no longer in the XI is dropped).
    const [striker, nonStriker] = resolveOpeners(batters, opener1, opener2)
    // Only a bowler of the side now fielding (a toss change or an amended XI drops an earlier pick).
    const bowler = openingBowler && bowlers.some(p => p.id === openingBowler) ? openingBowler : null

    return (
      <div style={{ minHeight: '100vh' }}>
        {statusBanners()}
        <SetupPhaseHeader step={3} title="Select Openers" />
      <div style={{ maxWidth: 600, margin: '0 auto', padding: '24px 20px 40px' }}>
        <div style={{ marginBottom: 24 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 900, textTransform: 'uppercase', lineHeight: 1 }}>
            Select Openers
          </div>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>
            Batting: <strong style={{ color: 'var(--text)' }}>{battingSide === match.our_team_side ? ourName : 'Opposition'}</strong>
          </div>
        </div>

        <OpenersPicker
          batters={batters}
          bowlers={bowlers}
          playerName={playerName}
          striker={striker}
          nonStriker={nonStriker}
          bowler={bowler}
          onChange={o => { setOpener1(o.striker); setOpener2(o.nonStriker); setOpeningBowler(o.bowler) }}
        />
        <div style={{ height: 18 }} />

        {error && <p style={{ color: 'var(--red)', fontSize: 13, marginBottom: 12 }}>{error}</p>}
        {!online && <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 12 }}>{OFFLINE_HINT}</p>}

        <div style={{ display: 'flex', gap: 10 }}>
          {canGoBack && (
            <button className="btn btn-ghost"
              style={{ padding: 14, fontSize: 16 }}
              onClick={() => setPhase(matchStarted ? 'setup_teams' : 'toss')}>
              {matchStarted ? '← Amend XI' : '← Back'}
            </button>
          )}
          <button className="btn btn-primary"
          disabled={!striker || !nonStriker || !bowler || setupBusy || !online}
          style={{ flex: 1, justifyContent: 'center', padding: 14, fontSize: 16 }}
          onClick={() => void confirmOpeners(battingSide, striker, nonStriker, bowler)}>
          {setupBusy ? 'Starting…' : 'Start Scoring →'}
          </button>
        </div>
      </div>
      </div>
    )
  }

  /** complete_match: the server writes the result and releases the lock. */
  async function finishMatch() {
    if (submittingRef.current) return // a double tap must not send complete_match twice
    submittingRef.current = true
    setSubmitting(true)
    const r = await runWrite(() => completeMatch(db, match.id, lock.sessionId()))
    submittingRef.current = false
    setSubmitting(false)
    setPhase('match_complete')
    if (!r.ok) return
    const res = r.value as { result_text?: string } | null
    setMatchResultText(res?.result_text ?? null)
    setMatchStatus('completed')
    lock.stop()
  }

  /** After innings 1 closes: the pending innings 2 row (with the server's chase target). */
  async function loadNextInnings(afterNumber: number) {
    try {
      const next = (await getScoringSetup(db, match.id)).innings.find(i => i.innings_number === afterNumber + 1)
      setNextInnings(next ? toInningsData(next) : null)
    } catch { /* target falls back to runs + 1 */ }
  }

  const sideName = (side: 'home' | 'away') => side === match.our_team_side ? ourName : (match.opponentName ?? 'Opponents')
  // Read-only: opening the scorecard never touches the lock; earlier innings are one read inside the panel.
  const openScorecard = () => {
    if (typeof window !== 'undefined' && window.matchMedia?.(TABLET_SIDEWAYS_QUERY).matches) setLeftTab('scorecard')
    else setShowScorecard(true)
  }
  const scorecardPanel = (variant: 'dialog' | 'tab') => innings && (
    <ScorecardPanel
      matchId={match.id}
      currentInningsId={innings.id}
      current={localScorecard(state, playerName, b => dismissalShortText(b, playerName), balls)}
      currentLabel={`Innings ${innings.innings_number} · ${sideName(innings.batting_side)}`}
      online={online}
      variant={variant}
      onClose={variant === 'dialog' ? () => setShowScorecard(false) : undefined}
      sideName={sideName}
    />
  )

  // ── PHASE: innings_break ──────────────────────────────────────
  if (phase === 'innings_break' && innings) {
    const bowlingSide = innings.batting_side === 'home' ? 'away' : 'home'
    return (
      <>
      {statusBanners()}
      <InningsBreakFlow
        completedState={state}
        innings2BattingSide={bowlingSide}
        oversPerInnings={oversPerInnings}
        target={nextInnings?.target ?? null}
        battingPlayers={matchPlayers.filter(p => p.side === bowlingSide && !p.is_substitute)}
        bowlingPlayers={matchPlayers.filter(p => p.side === innings.batting_side && !p.is_substitute)}
        playerName={playerName}
        battingName={sideName(innings.batting_side)}
        chasingName={sideName(bowlingSide)}
        onScorecard={() => setShowScorecard(true)}
        disabledReason={readOnlyReason ?? (online ? null : OFFLINE_HINT)}
        onStartInnings2={async (op1, op2, bowler, dls) => {
          const inningsNo = innings.innings_number + 1
          // DLS: revise the pending innings (overs + target) before it starts.
          if (dls) {
            let pendingId = nextInnings?.id
            if (!pendingId) {
              try { pendingId = (await getScoringSetup(db, match.id)).innings.find(i => i.innings_number === inningsNo)?.id } catch { /* below */ }
            }
            if (!pendingId) return 'Innings 2 was not found; reload the page.'
            const rev = await runWrite(() => reviseInnings(db, pendingId!, { overs: dls.overs, target: dls.target, isDls: true }, lock.sessionId()))
            if (!rev.ok) { setError(null); return rev.message }
          }
          setTeam1Score(state.totalRuns)
          setTeam1OversAllocated(dls ? Math.floor(state.legalBalls / 6) : oversPerInnings)
          const r = await runWrite(() => startInnings(db, match.id, inningsNo, op1, op2, bowler))
          if (!r.ok) { setError(null); return r.message }
          let row: ScorerInnings | undefined
          try { row = (await getScoringSetup(db, match.id)).innings.find(i => i.id === r.value) } catch { /* use defaults */ }
          // Reset all innings-1 state that must not leak into innings 2
          prevLegalBalls.current = 0
          prevWickets.current = 0
          serverMaxRef.current = 0
          unsyncedRef.current = new Set()
          setPendingNewBatterId(null)
          setPendingNewBowlerId(null)
          setShowChangeBowler(false)
          setShowNewBatter(false)
          setShowWicketModal(false)
          setMatchOptionsSheet(null)
          setInnings(row ? toInningsData(row) : {
            id: r.value, innings_number: inningsNo, batting_side: bowlingSide, status: 'in_progress',
            target: nextInnings?.target ?? state.totalRuns + 1, bonus_runs: nextInnings?.bonus_runs ?? 0, is_dls: false,
          })
          setNextInnings(null)
          setOpener1(op1); setOpener2(op2); setOpeningBowler(bowler)
          setBalls([])
          setPhase('scoring')
          return null
        }}
      />
      {showScorecard && scorecardPanel('dialog')}
      </>
    )
  }

  // ── PHASE: match_complete ─────────────────────────────────────
  // Finished (or nothing to review): the published result. Before finishing, the review below (after the scoring
  // state, so a ball can still be corrected).
  if (phase === 'match_complete' && (matchStatus === 'completed' || matchStatus === 'abandoned' || !innings)) {
    const abandoned = matchStatus === 'abandoned'
    const recorded = matchStatus === 'completed' || abandoned
    return (
      <div style={{ textAlign: 'center', padding: '48px 24px' }}>
        {statusBanners()}
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(28px, 10vw, 48px)', fontWeight: 900, color: 'var(--lime)', marginBottom: 16 }}>
          {abandoned ? 'Match Abandoned' : 'Match Complete'}
        </div>
        {matchResultText && (
          <p style={{ fontSize: 18, color: 'var(--text)', marginBottom: 8 }}>{matchResultText}</p>
        )}
        {recorded ? (
          <p style={{ color: 'var(--muted)', marginBottom: 24 }}>The match has been marked as {abandoned ? 'abandoned' : 'complete'}.</p>
        ) : (
          <>
            <p style={{ color: 'var(--muted)', marginBottom: 16 }}>All innings are closed. Record the result to finish the match.</p>
            {error && <p style={{ color: 'var(--red)', fontSize: 13, marginBottom: 12 }}>{error}</p>}
            <button className="btn btn-primary" disabled={!canWrite || !online} title={readOnlyReason ?? (online ? undefined : OFFLINE_HINT)}
              style={{ marginBottom: 16 }} onClick={() => void finishMatch()}>
              Complete match →
            </button>
            <br />
          </>
        )}
        <Link href={`/results/${match.id}`} className="btn btn-primary">
          View Scorecard →
        </Link>
      </div>
    )
  }

  // ── PHASE: scoring ────────────────────────────────────────────
  if (!innings) {
    return <div style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>Waiting for innings setup...</div>
  }

  const {
    effectiveStrikerId: derivedStrikerId,
    effectiveNonStrikerId: derivedNonStrikerId,
    effectiveBowlerId,
    needsNewBatter: wantsNewBatter,
    needsNewBowler,
  } = deriveEffectivePositions({
    state,
    ballCount: balls.length,
    pendingNewBatterId,
    pendingNewBowlerId,
    opener1,
    opener2,
    openingBowler,
    inningsOver,
    loneBatter: loneBatter(state, inningsRules),
  })

  // ⇅ Swap applies while the ball it was tapped after is still the last one (so to exactly the next ball).
  const swapKey = swapKeyFor(balls, innings.id)
  const lone = loneBatter(state, inningsRules)
  const canSwap = !!derivedStrikerId && !!derivedNonStrikerId && derivedStrikerId !== derivedNonStrikerId && !lone
  const swapped = canSwap && strikeSwap === swapKey
  const effectiveStrikerId = swapped ? derivedNonStrikerId : derivedStrikerId
  const effectiveNonStrikerId = swapped ? derivedStrikerId : derivedNonStrikerId

  // Who can come in: batting-side players (not substitutes) not at the crease who have not batted yet, or who
  // retired hurt and may resume (P2-9).
  const newBatterCandidates = matchPlayers.filter(p => {
    if (p.side !== innings.batting_side || p.is_substitute) return false
    if (p.id === state.currentStrikerId || p.id === state.currentNonStrikerId) return false
    const st = state.batterStats[p.id]
    return !st || (st.dismissalType === 'retired_hurt' && !st.isOut)
  })
  // Suggest the next in the batting order who has not batted (a retired-hurt batter resuming is never suggested).
  const suggestedBatterId = newBatterCandidates
    .filter(p => !state.batterStats[p.id] && p.batting_position != null)
    .sort((a, b) => a.batting_position! - b.batting_position!)[0]?.id ?? null
  // Nobody left to come in (e.g. the rest retired hurt): never trap the scorer in the picker — offer End Innings.
  // Only once the batting side is known: an empty list on reload (players not loaded yet) is not "nobody left".
  const noBatterAvailable = wantsNewBatter && battingSideSize > 0 && newBatterCandidates.length === 0
  const needsNewBatter = wantsNewBatter && !noBatterAvailable
  const showEndInnings = inningsOver || noBatterAvailable
  // Penalty runs (Match options) are off exactly when the pad could not record a ball: saving, no write access, or
  // a pending choice (next batter, bowler, end innings).
  const penaltyOff = submitting || !canWrite || needsNewBatter || needsNewBowler || showEndInnings

  // Skip this guard when needsNewBatter is true: a wicket was just taken and
  // opener1/opener2 are null (page reload mid-innings), but we still need to
  // render so the new-batter modal can appear. Without this, the scorer sees
  // "Waiting for innings setup..." instead of the replacement-picker.
  // Likewise when the innings is over (all out leaves an empty slot, but only "End Innings" is needed).
  // The review after innings 2 needs no batters or bowler (a correction may leave the crease empty).
  if ((!effectiveStrikerId || !effectiveBowlerId) && !needsNewBatter && !showEndInnings && phase !== 'match_complete') {
    return <div style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>Waiting for innings setup...</div>
  }

  const freeHit = state.nextBallIsFreeHit && freeHitRule
  // Everyone fielding (substitutes may take a catch or effect a run out) …
  const fieldingPlayers = matchPlayers.filter(p => p.side !== innings.batting_side)
  // … but substitutes may not bowl.
  const bowlingCandidates = fieldingPlayers.filter(p => !p.is_substitute)
  // Bowlers who have bowled their allocation (P2-21; record_ball rejects a further over with bowler_over_limit).
  const maxOvers = match.max_overs_per_bowler ?? null
  const bowlerBlocked: Record<string, string> = {}
  if (maxOvers != null) {
    for (const [id, bs] of Object.entries(state.bowlerStats)) {
      if (bs.legalBalls >= maxOvers * 6) bowlerBlocked[id] = `Bowled ${maxOvers} over${maxOvers !== 1 ? 's' : ''} (the maximum)`
    }
  }
  // Bowler of the last completed over (derived overs: queued balls carry a placeholder over_number).
  const prevBowlerId = state.legalBalls >= 6
    ? state.completedOvers[Math.floor(state.legalBalls / 6) - 1]?.[0]?.bowler_id
    : undefined
  // End of over N (N ≥ 2): suggest the bowler of over N − 1 (the one bowling from this end), when they may bowl.
  const oversDone = Math.floor(state.legalBalls / 6)
  // That over must have had one bowler: after a mid-over injury nobody is suggested (the injured bowler may not be fit).
  const endOver = oversDone >= 2 ? state.completedOvers[oversDone - 2] ?? [] : []
  const endBowlerId = endOver.length > 0 && endOver.every(b => b.bowler_id === endOver[0].bowler_id) ? endOver[0].bowler_id : null
  const suggestedBowlerId = endBowlerId && endBowlerId !== prevBowlerId && !bowlerBlocked[endBowlerId]
    && bowlingCandidates.some(p => p.id === endBowlerId) ? endBowlerId : null
  // Under each bowler: figures (once they have bowled) and, with a per-bowler limit, the overs left.
  const bowlerDetails: Record<string, string> = {}
  for (const p of bowlingCandidates) {
    const bs = state.bowlerStats[p.id]
    const parts: string[] = []
    if (bs) parts.push(`${bs.overs.replace(/\.0$/, '')}-${bs.maidens}-${bs.runs}-${bs.wickets}`)
    if (maxOvers != null) {
      const left = Math.max(0, maxOvers * 6 - (bs?.legalBalls ?? 0))
      parts.push(`${Math.floor(left / 6)}${left % 6 ? `.${left % 6}` : ''} left`)
    }
    if (parts.length) bowlerDetails[p.id] = parts.join(' · ')
  }
  // Undo / correct / end / declare / complete / abandon / penalty-to-fielding are online-only and need the
  // queue empty (they act on the server's balls, not on balls still waiting to sync).
  const onlineOnlyReason: string | null = readOnlyReason
    ?? (!online ? OFFLINE_HINT
      : queueCount > 0 ? `Sync the ${queueCount} unsynced ball${queueCount !== 1 ? 's' : ''} first.`
      : null)

  /** DLS revision in innings 2: team 1's runs and overs come from the live state view (survives a reload). */
  async function openDlsDialog() {
    try {
      const inn1 = (await getInningsStates(db, match.id)).find(i => i.innings_number === 1)
      if (inn1) {
        const legal = inn1.legal_balls ?? 0
        setTeam1Score(inn1.total_runs ?? 0)
        setTeam1OversAllocated(legal < match.overs_per_innings * 6 ? Math.floor(legal / 6) : match.overs_per_innings)
      }
    } catch { /* keep the values from the innings break */ }
    setRevisedTeam2Overs(oversPerInnings)
    setShowReviseDlsDialog(true)
  }

  async function submitBall(partialBall: Partial<BallEvent>) {
    // Double-tap / submit+undo race guard — checked synchronously before any async work
    if (submittingRef.current) return
    if (!innings?.id) return
    if (!canWriteRef.current) { setError(readOnlyReason ?? 'Read-only.'); return }
    if (['completed', 'declared', 'abandoned'].includes(innings.status)) {
      setError('Innings is already complete.'); return
    }
    if (authWarning) { setError('Session expired — please refresh and log in again.'); return }

    // Block if the innings has already reached a natural end (target met, all out, overs up)
    if (inningsOver) {
      setError('Innings is already over — click "End Innings" to continue.')
      return
    }

    const validation = validateBall(partialBall, state, {
      overs_per_innings: oversPerInnings,
      free_hit_on_no_ball: freeHitRule,
    })
    if (!validation.valid) { setError(validation.error); return }
    setError(null)

    submittingRef.current = true
    setSubmitting(true)
    try {
      // The server computes sequence/over/ball; the client sends the sequence it expects (last stored + unsynced + 1).
      const expected = serverMaxRef.current + unsyncedRef.current.size + 1
      // ball_in_over: at an over boundary currentOverBalls shows the completed over (6 balls),
      // not the new (empty) over — so force 0 when we're starting a fresh over.
      const isStartOfNewOver = state.legalBalls > 0 && state.legalBalls % 6 === 0
      const newBall: BallEvent = {
        id: crypto.randomUUID(),
        innings_id: innings.id,
        match_id: match.id,
        sequence_number: expected,
        over_number: Math.floor(state.legalBalls / 6),
        ball_in_over: isStartOfNewOver ? 0 : state.currentOverBalls.length,
        batter_id: effectiveStrikerId!,
        non_striker_id: effectiveNonStrikerId ?? effectiveStrikerId!,
        bowler_id: effectiveBowlerId!,
        runs_off_bat: 0,
        extras_type: null,
        extras_runs: 0,
        is_boundary_four: false,
        is_boundary_six: false,
        dismissal_type: null,
        dismissed_player_id: null,
        fielder_id: null,
        fielder_substitute_name: null,
        penalty_reason: null,
        penalty_to_fielding: false,
        commentary: null,
        created_at: new Date().toISOString(),
        ...partialBall,
      }

      // Generate commentary text from the state before this ball
      newBall.commentary = generateCommentary(newBall, state, playerName)

      // Compute state after this ball to detect a natural end caused by it
      const nextState = computeInningsState([...balls, newBall], playerNameMap, { bonusRuns })
      const endsInnings = inningsOverFor(nextState)

      // Optimistic row (replaced by the server's row once recorded)
      setBalls(prev => [...prev, newBall])
      unsyncedRef.current.add(newBall.id)
      // Consume pending selections — engine will now derive positions from ball events
      setPendingNewBatterId(null)
      setPendingNewBowlerId(null)

      const input = toBallInput(newBall)
      const dropOptimistic = () => {
        unsyncedRef.current.delete(newBall.id)
        setBalls(prev => prev.filter(b => b.id !== newBall.id))
      }
      // Balls already waiting must reach the server first (sequence order), so a new ball joins the queue.
      const queuedBefore = await pendingCount(match.id).catch(() => 0)
      let recorded = false
      let networkFailed = false
      if (online && queuedBefore === 0 && !attentionRef.current) {
        const tryRecord = async () => {
          applyServerRow(await recordBall(db, input, expected, lockRef.current.sessionId()))
          recorded = true
        }
        try {
          await tryRecord()
        } catch (raw) {
          let e = toDbError(raw)
          // A lapsed lock (heartbeat over 2 minutes old) is revived and the ball sent once more.
          if (e.code === 'NOT_LOCK_HOLDER' && (await lockRef.current.markLost())) {
            try { await tryRecord() } catch (again) { e = toDbError(again) }
          }
          if (!recorded) {
            if (!isNetworkError(e)) {
              dropOptimistic()
              if (e.code === 'SEQUENCE_CONFLICT') {
                void reloadBalls().catch(() => undefined)
                setError(`${e.message} Please enter the ball again.`)
              } else {
                // NOT_LOCK_HOLDER here: markLost already went read-only, or revived a lock the server still refuses.
                if (e.code === 'NOT_LOCK_HOLDER' && lockRef.current.status === 'held') lockRef.current.declareLost()
                setError(e.message)
              }
              return
            }
            networkFailed = true
          }
        }
      }
      if (!recorded) {
        const { warned, blocked } = await enqueueBall({ matchId: match.id, inningsId: innings.id, ball: input, expectedSequence: expected })
        if (blocked) { dropOptimistic(); setError('Offline queue full (300 balls). Connect to sync.'); return }
        if (strikeSwap) setStrikeSwap(null) // the swap is in the queued ball; strike follows the log from here
        if (warned) setError('Warning: 250+ balls in offline queue.')
        else if (networkFailed) setError('Save failed — ball queued for retry when connection restores.')
        await refreshPending()
        if (online && !networkFailed) flush()
      } else {
        if (strikeSwap) setStrikeSwap(null) // the swap is in the recorded ball; strike follows the log from here
        if ((await pendingCount(match.id).catch(() => 0)) > 0) flush()
      }

      // Professional mode: show annotation panel for this ball (always skippable)
      if (professional) {
        setPendingAnnotationBallId(newBall.id)
        setPendingAnnotationBowlerId(effectiveBowlerId ?? null)
        setPendingAnnotationBatterId(effectiveStrikerId ?? null)
      }

      // Prompt scorer to confirm end — they may want to undo a misclick
      if (endsInnings) {
        setEndInningsBallId(newBall.id)
      }
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  /**
   * Professional annotation: part of the payload while the ball is still queued (re-enqueue keeps its place);
   * once sent (or in flight) it is applied with correct_ball after the server has the ball.
   */
  async function persistAnnotation(ballId: string, annotation: BallAnnotation) {
    const patch = annotationPatch(annotation)
    if (Object.keys(patch).length === 0) return
    pendingAnnotationsRef.current.set(ballId, annotation)
    setBalls(prev => prev.map(b => (b.id === ballId ? { ...b, ...(patch as Partial<BallEvent>) } : b)))
    if (unsyncedRef.current.has(ballId)) {
      const item = (await listQueued(match.id)).find(q => q.id === ballId)
      if (item) {
        await enqueueBall({ matchId: item.matchId, inningsId: item.inningsId, ball: { ...item.ball, ...patch }, expectedSequence: item.expectedSequence })
      }
      return // in flight: syncAnnotation runs when the row comes back
    }
    if (!online || !canWriteRef.current) return // applied after the next sync
    await syncAnnotation({ id: ballId } as BallRow, false)
  }

  async function undoLastBall(ballId: string) {
    // Don't allow undo while a ball submit is in flight — state would be stale
    if (submittingRef.current) return
    if (onlineOnlyReason) { setError(onlineOnlyReason); return }
    submittingRef.current = true
    setSubmitting(true)
    try {
      const ballToUndo = balls.find(b => b.id === ballId)

      // Snapshot ref values BEFORE the optimistic removal so we can restore them
      // if the server refuses — otherwise the rollback triggers the
      // over-boundary and wicket useEffects spuriously.
      const preUndoLegalBalls = prevLegalBalls.current
      const preUndoWickets    = prevWickets.current

      setBalls(prev => {
        const filtered = prev.filter(b => b.id !== ballId)
        // Recompute to get accurate counts BEFORE the useEffect runs,
        // so the boundary/wicket useEffects don't fire spuriously.
        const newState = computeInningsState(filtered, new Map())
        prevLegalBalls.current = newState.legalBalls
        prevWickets.current    = newState.wickets
        return filtered
      })

      // Clear modal state triggered by the undone ball
      // A pending batter/bowler is only ever chosen before the next ball, so any undo makes it stale (P2-19):
      // clear both and close the pickers; positions are re-derived from the remaining balls and re-prompted.
      setShowNewBatter(false)
      setPendingNewBatterId(null)
      setPendingNewBowlerId(null)
      setShowChangeBowler(false)

      const r = await runWrite(() => undoLastBallRpc(db, innings!.id, lock.sessionId()), 'Failed to undo: ')
      if (r.ok) {
        setStrikeSwap(null) // never bring a swap back: strike is as the log has it
        serverMaxRef.current = maxSeq(balls.filter(b => b.id !== ballId))
        if (r.value !== ballId) await reloadBalls() // the server's last ball was another one
      } else {
        // Restore pre-undo ref values before re-reading so the useEffects
        // see no net change and don't re-fire the change-bowler / new-batter modals.
        prevLegalBalls.current = preUndoLegalBalls
        prevWickets.current    = preUndoWickets
        await reloadBalls().catch(() => undefined)
      }
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  async function correctBall(updated: BallEvent) {
    // Validate boundary flags before applying — these are the only things
    // CorrectBallModal can change, so we check only ball-level constraints.
    if (updated.is_boundary_four && updated.is_boundary_six) {
      setError('A delivery cannot be both a four and a six.'); return
    }
    if (updated.is_boundary_four && updated.runs_off_bat !== 4) {
      setError('Boundary four requires runs_off_bat = 4.'); return
    }
    if (updated.is_boundary_six && updated.runs_off_bat !== 6) {
      setError('Boundary six requires runs_off_bat = 6.'); return
    }
    if (updated.extras_type === 'wide' && updated.runs_off_bat > 0) {
      setError('Bat runs cannot be scored off a wide.'); return
    }
    if (updated.batter_id === updated.non_striker_id) {
      setError('Striker and non-striker must be different players.'); return
    }
    const RETIREMENTS = ['retired_hurt', 'retired_out', 'timed_out']
    if (updated.dismissal_type && RETIREMENTS.includes(updated.dismissal_type)
        && (updated.extras_type !== null || updated.runs_off_bat > 0 || updated.extras_runs > 0)) {
      setError('A retirement or timed out is recorded without runs or extras.'); return
    }
    const original = balls.find(b => b.id === updated.id)
    const isLatest = balls.length > 0 && balls[balls.length - 1].id === updated.id
    const outBefore = original?.dismissal_type ? original.dismissed_player_id : null
    const outAfter = updated.dismissal_type ? updated.dismissed_player_id : null
    const outEndBefore = outBefore === null ? null : outBefore === original?.non_striker_id ? 'non_striker' : 'striker'
    const outEndAfter = outAfter === null ? null : outAfter === updated.non_striker_id ? 'non_striker' : 'striker'
    if (!isLatest && outEndBefore !== outEndAfter) {
      // Adding/removing a wicket mid-innings changes who comes in on every later ball (P2-19).
      setError('A wicket can be added, removed or moved to the other end only on the latest ball.'); return
    }
    if (onlineOnlyReason) { setError(onlineOnlyReason); return }

    // Build corrected list and compute which downstream balls need batter swaps
    const correctedList = balls.map(b => b.id === updated.id ? updated : b)
    const correctedIndex = correctedList.findIndex(b => b.id === updated.id)
    const { updates: cascades, conflict } = recomputeBatterSequence(correctedList, correctedIndex)
    if (conflict) {
      // Nothing is written: the server would reject a later dismissal that no longer fits (P2-8).
      setError(conflict.reason); return
    }

    // Optimistic update: corrected ball + any cascaded batter swaps
    setBalls(correctedList.map(b => {
      const c = cascades.find(u => u.id === b.id)
      return c ? { ...b, batter_id: c.batter_id, non_striker_id: c.non_striker_id } : b
    }))
    setCorrectingBall(null)
    setStrikeSwap(null)
    // A pending batter/bowler was chosen for the old version of the innings: re-derive and re-prompt (as undo does).
    setShowNewBatter(false)
    setPendingNewBatterId(null)
    setPendingNewBowlerId(null)
    setShowChangeBowler(false)

    // Persist through correct_ball (the server re-validates the innings after each one).
    const sid = lock.sessionId()
    const r = await runWrite(async () => {
      await correctBallRpc(db, updated.id, {
        runs_off_bat:      updated.runs_off_bat,
        extras_type:       updated.extras_type,
        extras_runs:       updated.extras_runs,
        // Only a no-ball may carry noball_runs_type (server constraint): clear it when the correction changes the type.
        noball_runs_type:  updated.extras_type === 'no_ball' ? (updated.noball_runs_type ?? 'bat') : null,
        is_boundary_four:  updated.is_boundary_four,
        is_boundary_six:   updated.is_boundary_six,
        batter_id:         updated.batter_id,
        non_striker_id:    updated.non_striker_id,
        bowler_id:         updated.bowler_id,
        dismissal_type:    updated.dismissal_type,
        dismissed_player_id: updated.dismissed_player_id,
        fielder_id:        updated.fielder_id,
        fielder_substitute_name: updated.fielder_substitute_name,
        fielder2_id:       updated.fielder2_id ?? null,
        fielder2_substitute_name: updated.fielder2_substitute_name ?? null,
        // The stored text was written for the original ball; rewrite it so it matches the correction.
        commentary:        generateCommentary(updated, null, playerName),
      }, sid)
      for (const c of cascades) {
        await correctBallRpc(db, c.id, { batter_id: c.batter_id, non_striker_id: c.non_striker_id }, sid)
      }
    }, 'Failed to save correction: ')
    void r
    await reloadBalls().catch(() => undefined) // server truth (over numbers are renumbered server-side)
  }

  async function correctOverBowler(overNumber: number, newBowlerId: string) {
    if (onlineOnlyReason) { setError(onlineOnlyReason); return }
    const ballIds = balls.filter(b => b.over_number === overNumber).map(b => b.id)
    setBalls(prev => prev.map(b => b.over_number === overNumber ? { ...b, bowler_id: newBowlerId } : b))
    setShowCorrectBowler(false)
    const sid = lock.sessionId()
    await runWrite(async () => {
      for (const id of ballIds) await correctBallRpc(db, id, { bowler_id: newBowlerId }, sid)
    }, 'Failed to correct bowler: ')
    await reloadBalls().catch(() => undefined)
  }

  async function handlePenalty(reason: string, toFielding: boolean) {
    setShowPenaltyModal(false)
    if (!toFielding) {
      // Penalty runs to the batting side: a penalty event (non-delivery) in this innings.
      await submitBall({ extras_type: 'penalty', extras_runs: 5, runs_off_bat: 0, penalty_reason: reason, penalty_to_fielding: false })
      return
    }
    if (!innings) return
    // To the fielding side: award_penalty_runs adds them to that side's (next) innings.
    const fieldingSide = innings.batting_side === 'home' ? 'away' : 'home'
    const r = await runWrite(() => awardPenaltyRuns(db, match.id, fieldingSide, 5, reason, lock.sessionId()))
    if (r.ok) {
      setNotice(`5 penalty runs awarded to ${fieldingSide === match.our_team_side ? ourName : (match.opponentName ?? 'Opponents')}.`)
      if (innings.innings_number === 1) void loadNextInnings(1)
      else {
        // The runs went to the side that batted first: the server moved this innings' chase target (P2-23).
        const row = (await getScoringSetup(db, match.id).catch(() => null))?.innings.find(i => i.id === innings.id)
        if (row) setInnings(prev => prev ? { ...prev, target: row.target, bonus_runs: row.bonus_runs } : prev)
      }
    }
  }

  async function handleEndInnings(reason?: string) {
    if (submittingRef.current) return
    if (!innings) return
    if (onlineOnlyReason) { setError(onlineOnlyReason); return }
    submittingRef.current = true
    setSubmitting(true)
    try {
      if (innings.status === 'in_progress') {
        const why = reason ?? naturalEndReason(
          innings.target != null && state.totalRuns >= innings.target,
          state.wickets >= allOutWickets(inningsRules),
        )
        const r = await runWrite(() => endInnings(db, innings.id, why, lock.sessionId()))
        if (!r.ok) return
        setInnings(prev => prev ? { ...prev, status: 'completed' } : prev)
      }
      if (innings.innings_number >= 2) {
        setPhase('match_complete') // the review: the scorer finishes (complete_match) from there
      } else {
        await loadNextInnings(innings.innings_number)
        setPhase('innings_break')
      }
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  async function handleDeclare() {
    if (!innings) return
    setShowDeclareConfirm(false)
    if (onlineOnlyReason) { setError(onlineOnlyReason); return }
    const r = await runWrite(() => declareInnings(db, innings.id, lock.sessionId()))
    if (!r.ok) return
    setInnings(prev => prev ? { ...prev, status: 'declared' } : prev)
    if (innings.innings_number >= 2) {
      setPhase('match_complete') // the review: the scorer finishes (complete_match) from there
    } else {
      await loadNextInnings(innings.innings_number)
      setPhase('innings_break')
    }
  }

  async function handleAbandon() {
    if (!innings) return
    const r = await runWrite(() => abandonMatch(db, match.id, abandonReason || 'Match abandoned'))
    if (!r.ok) return
    lock.stop() // abandon_match releases the lock
    setShowAbandonFlow(false)
    window.location.assign('/admin/matches')
  }

  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null
  // The event line: the last ball's wicket, else a bowler who has not bowled yet in this innings coming on.
  const lastWicketOut = lastBall?.dismissal_type && lastBall.dismissed_player_id ? lastBall.dismissed_player_id : null
  const eventLine = lastWicketOut && lastBall
    ? `${playerName(lastWicketOut)} ${dismissalShortText(lastBall, playerName)} ${state.batterStats[lastWicketOut]?.runs ?? 0} (${state.batterStats[lastWicketOut]?.balls ?? 0})`
    : effectiveBowlerId && !needsNewBowler && !state.bowlerStats[effectiveBowlerId]
      ? `${playerName(effectiveBowlerId)} comes into the attack.`
      : null
  const undoControl = (
    <UndoButton lastBall={lastBall} playerName={playerName} onUndo={undoLastBall} disabled={submitting} disabledReason={onlineOnlyReason} />
  )

  const overs = groupByOver(balls)
  const completedOvers = overs.slice(0, -1).map(o => o.balls)


  const correctionModals = (
    <>
      {showBallPicker && (
        <BallPickerSheet
          balls={balls}
          playerName={playerName}
          onPick={b => { setShowBallPicker(false); setCorrectingBall(b) }}
          onClose={() => setShowBallPicker(false)}
        />
      )}

      {correctingBall && innings && (
        <CorrectBallModal
          ball={correctingBall}
          playerName={playerName}
          battingPlayers={matchPlayers.filter(p => p.side === innings.batting_side && !p.is_substitute)}
          bowlers={matchPlayers.filter(p => p.side !== innings.batting_side && !p.is_substitute)}
          fieldingPlayers={matchPlayers.filter(p => p.side !== innings.batting_side)}
          isLatestBall={balls.length > 0 && balls[balls.length - 1].id === correctingBall.id}
          onSave={correctBall}
          disabledReason={onlineOnlyReason}
          onClose={() => setCorrectingBall(null)}
        />
      )}
    </>
  )

  // ── PHASE: match_complete, before finishing: review the result, correct a ball, then publish ──
  if (phase === 'match_complete') {
    const target = innings.target ?? null
    const chasing = sideName(innings.batting_side)
    const defending = sideName(innings.batting_side === 'home' ? 'away' : 'home')
    const result = target != null
      ? provisionalResult({ target, runs: state.totalRuns, wickets: state.wickets, allOut: allOutWickets(inningsRules), chasingName: chasing, defendingName: defending })
      : null
    const top = topScore(state, playerName)
    const best = bestBowling(state, playerName)
    const finishOff = onlineOnlyReason
    const reviewCard: React.CSSProperties = { background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: '14px 16px', marginBottom: 12 }
    const reviewRow: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, color: 'var(--muted)', padding: '3px 0' }
    return (
      <>
        {statusBanners()}
        <div style={{ maxWidth: 560, margin: '0 auto', padding: '20px 20px 48px' }}>
          <section aria-label="Result" style={{ ...reviewCard, textAlign: 'center', borderColor: 'rgb(var(--c-green) / 0.4)' }}>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Result</div>
            {result && <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, margin: '4px 0', color: 'rgb(var(--c-green))' }}>{result}</div>}
            <div style={{ color: 'var(--muted)', fontSize: 14 }}>
              {chasing} {state.totalRuns}/{state.wickets} ({state.oversDisplay} ov){target != null ? ` · target ${target}` : ''}
            </div>
            <div style={{ color: 'var(--dim)', fontSize: 12, marginTop: 6 }}>Published when you finish the match.</div>
          </section>
          {!inningsOver && (
            <p role="alert" style={{ ...reviewCard, borderColor: 'rgb(var(--c-amber) / 0.5)', color: 'rgb(var(--c-amber))', fontSize: 13 }}>
              This chase hasn’t reached a natural end (target, all out or last over). The innings is closed and can’t be
              reopened: finishing publishes this result.
            </p>
          )}
          {(top || best) && (
            <section aria-label="Highlights" style={reviewCard}>
              {top && <div style={reviewRow}><span>Top score</span><b>{top}</b></div>}
              {best && <div style={reviewRow}><span>Best bowling</span><b>{best}</b></div>}
            </section>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => setShowScorecard(true)}
            style={{ width: '100%', justifyContent: 'center', minHeight: 48, marginBottom: 8 }}>
            View full scorecard
          </button>
          <button type="button" className="btn btn-ghost" disabled={!!finishOff || balls.length === 0} onClick={() => setShowBallPicker(true)}
            style={{ width: '100%', justifyContent: 'center', minHeight: 48, marginBottom: 20 }}>
            Correct a ball before finishing
          </button>
          {error && <p style={{ color: 'var(--red)', fontSize: 13, marginBottom: 12 }}>{error}</p>}
          <button type="button" className="btn btn-primary" disabled={!!finishOff || submitting} title={finishOff ?? undefined}
            onClick={() => void finishMatch()}
            style={{ width: '100%', justifyContent: 'center', minHeight: 54, fontSize: 16 }}>
            Finish match and publish result
          </button>
          {finishOff && <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 8, textAlign: 'center' }}>{finishOff}</p>}
        </div>
        {showScorecard && scorecardPanel('dialog')}
        {correctionModals}
      </>
    )
  }

  return (
    <>
    <style>{`
      .scorer-shell {
        /* Responsive scale tokens — all scorer sizes derive from these */
        --sf-score:     clamp(26px, 4.5dvh, 44px);
        --sf-score-wkt: clamp(18px, 3.2dvh, 32px);
        --sf-stat:      clamp(13px, 2dvh,   18px);
        --sf-body:      clamp(12px, 1.85dvh, 16px);
        --sf-small:     clamp(10px, 1.5dvh,  13px);
        --sf-label:     clamp(9px,  1.3dvh,  12px);
        --sf-row-pad:   clamp(5px,  0.85dvh,  9px);
        --sf-strip-val: clamp(12px, 1.9dvh,  17px);
      }
      .scorer-wicket-btn {
        width: 100%; padding: 0; border-radius: 10px;
        background: rgb(var(--c-red-brick) / 0.18); border: 1px solid var(--red);
        color: var(--red); font-family: var(--font-body); font-weight: 800;
        font-size: clamp(11px, min(2.2dvh, 1.6vw), 17px); cursor: pointer; letter-spacing: 0.04em; text-transform: uppercase;
        display: flex; align-items: center; justify-content: center; gap: 8px;
        min-height: 44px; touch-action: manipulation; overflow: hidden; line-height: 1.1; text-align: center;
        box-shadow: 0 0 0 1px rgb(var(--c-red-brick) / 0.3), 0 4px 16px rgb(var(--c-red-brick) / 0.12);
      }
      /* Upright the button is a quarter of the screen width: size the label to fit it (it wraps on a free hit). */
      @media not all and (min-width: 640px) and (min-aspect-ratio: 6/5) {
        .scorer-wicket-btn { font-size: clamp(11px, min(2.2dvh, 3.6vw), 17px); letter-spacing: 0.02em; gap: 4px; padding: 0 3px; }
      }
      .scorer-undo-key {
        width: 100%; min-height: 44px; border-radius: 10px; background: transparent;
        border: 1px solid rgb(var(--c-red-brick) / 0.4); color: var(--red); font-family: var(--font-body); font-weight: 600;
        font-size: clamp(11px, 1.8dvh, 14px); display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 2px; line-height: 1; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
      }
      .scorer-undo-key > span:first-child { font-size: clamp(16px, 2.6dvh, 22px); }
      .scorer-undo-key:disabled { opacity: 0.35; cursor: not-allowed; }
      .scorer-wicket-btn:disabled { opacity: 0.35; cursor: not-allowed; box-shadow: none; }
      .scorer-block-btn {
        width: 100%; justify-content: center; min-height: 64px;
        font-size: 17px; margin-bottom: 8px;
      }
      .scorer-saving-badge {
        position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 1; pointer-events: none;
        padding: 6px 14px; border-radius: 999px; background: var(--panel); border: 1px solid rgb(var(--c-blue-mid) / 0.3);
        font-size: 12px; color: var(--blue-mid); font-weight: 600; letter-spacing: 0.02em;
      }
    `}</style>
    <div className="scorer-shell">
      <ScoringLayout
        banners={<>
          {statusBanners(true)}
          {authWarning && (
            <div style={{ background: 'rgb(var(--c-yellow-2) / 0.1)', borderBottom: '1px solid var(--gold)', padding: '10px 20px', textAlign: 'center', fontSize: 13, color: 'var(--gold)' }}>
              Session expired — please refresh and log in again
            </div>
          )}
          {error && (
            <div style={{ margin: '4px 16px', background: 'rgb(var(--c-red-brick) / 0.1)', border: '1px solid var(--red)', borderRadius: 8, padding: '8px 12px', fontSize: 12, color: 'var(--red)', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <span style={{ flex: 1, lineHeight: 1.5 }}>{error}</span>
              <button onClick={() => setError(null)} style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 0, flexShrink: 0, opacity: 0.7 }} aria-label="Dismiss error">×</button>
            </div>
          )}
          {notice && (
            <div style={{ margin: '4px 16px', background: 'rgb(var(--c-blue-mid) / 0.08)', border: '1px solid rgb(var(--c-blue-mid) / 0.3)', borderRadius: 8, padding: '8px 12px', fontSize: 12, color: 'var(--text)', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <span style={{ flex: 1, lineHeight: 1.5 }}>{notice}</span>
              <button onClick={() => setNotice(null)} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 0, flexShrink: 0 }} aria-label="Dismiss notice">×</button>
            </div>
          )}
        </>}
        top={
          <ScorerTopBar
            backHref="/admin/matches"
            syncText={!online ? null : queueCount > 0 ? `${queueCount} to sync` : 'all saved'}
            competition={match.competitionName}
            oversLimit={oversPerInnings}
            battingName={sideName(innings.batting_side)}
            bowlingName={sideName(innings.batting_side === 'home' ? 'away' : 'home')}
            runs={state.totalRuns}
            wickets={state.wickets}
            oversDisplay={state.oversDisplay}
            inningsNumber={innings.innings_number}
            target={innings.target ?? null}
            chase={chaseLine({ target: innings.target ?? null, runs: state.totalRuns, legalBalls: state.legalBalls, oversPerInnings })}
            runRate={state.legalBalls > 0 ? ((state.totalRuns / state.legalBalls) * 6).toFixed(2) : ''}
            freeHit={freeHit}
            isDls={!!innings.is_dls}
            lastOver={(() => { const r = oversPerInnings * 6 - state.legalBalls; return r > 0 && r <= 6 })()}
          />
        }
        match={
          <MatchPanel
            state={state}
            playerName={playerName}
            completedOvers={completedOvers}
            onBallTap={setCorrectingBall}
            detail="full"
            strikerId={effectiveStrikerId}
            nonStrikerId={effectiveNonStrikerId}
            bowlerId={effectiveBowlerId}
            matchPlayers={matchPlayers}
            onSwap={() => setStrikeSwap(strikeSwap === swapKey ? null : swapKey)}
            swapDisabled={!canSwap || !canWrite || submitting || needsNewBatter || needsNewBowler || showEndInnings}
            event={eventLine}
          />
        }
        pad={<>
          {submitting && <div className="scorer-saving-badge" role="status">Saving…</div>}
          <ScoringPad
            onRun={(runs, isFour, isSix) => submitBall({ runs_off_bat: runs, is_boundary_four: isFour, is_boundary_six: isSix })}
            onWicket={() => setShowWicketModal(true)}
            onExtra={(type, extrasRuns, batRuns, noballRunsType) => submitBall({
              extras_type: type, extras_runs: extrasRuns, runs_off_bat: batRuns,
              ...(type === 'no_ball' ? { noball_runs_type: noballRunsType ?? 'bat' } : {}),
            })}
            onOptions={() => setMatchOptionsSheet('menu')}
            optionsDisabled={!canWrite}
            onScorecard={openScorecard}
            onEditBall={() => setShowBallPicker(true)}
            editDisabled={balls.length === 0 || !canWrite || submitting}
            undo={<UndoButton variant="key" lastBall={lastBall} playerName={playerName} onUndo={undoLastBall} disabled={submitting || !canWrite} disabledReason={onlineOnlyReason} />}
            disabled={submitting || !canWrite}
            wicketDisabled={submitting || !canWrite}
            wicketLabel={freeHit ? 'WICKET (RO only)' : 'WICKET'}
            saving={submitting}
            prompt={needsNewBatter ? (
              <>
                <button className="btn btn-primary scorer-block-btn" disabled={!canWrite} onClick={() => setShowNewBatter(true)}>
                  Wicket — Choose next batter →
                </button>
                {canWrite && <div style={{ marginTop: 10 }}>{undoControl}</div>}
              </>
            ) : needsNewBowler ? (
              <>
                <button className="btn btn-primary scorer-block-btn" disabled={!canWrite} onClick={() => setShowChangeBowler(true)}>
                  Over complete — Choose bowler →
                </button>
                {canWrite && <div style={{ marginTop: 10 }}>{undoControl}</div>}
              </>
            ) : showEndInnings ? (
              <>
                <button className="btn btn-primary" onClick={() => void handleEndInnings(inningsOver ? undefined : 'No batter available')} disabled={!!onlineOnlyReason || submitting}
                  title={onlineOnlyReason ?? undefined}
                  style={{ fontSize: 17, width: '100%', justifyContent: 'center', minHeight: 64 }}>
                  End Innings →
                </button>
                {onlineOnlyReason && <div style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', marginTop: 6 }}>{onlineOnlyReason}</div>}
                {canWrite && <div style={{ marginTop: 10 }}>{undoControl}</div>}
              </>
            ) : undefined}
          />
        </>}
        scorecardTabs
        scorecardTab={leftTab === 'scorecard' ? scorecardPanel('tab') : null}
        tab={leftTab}
        onTab={setLeftTab}
      />

      {showScorecard && scorecardPanel('dialog')}

      {/* Match options bottom sheet */}
      {matchOptionsSheet !== null && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 900, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
          <div style={{ flex: 1, background: 'rgba(0,0,0,0.6)' }} onClick={() => setMatchOptionsSheet(null)} />
          <div style={{
            background: 'var(--panel)', border: '1px solid var(--border)',
            borderRadius: '20px 20px 0 0', padding: '0 20px',
            paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
            maxHeight: '80dvh', overflowY: 'auto',
          }}>
            <div style={{ display: 'flex', justifyContent: 'center', padding: '10px 0 4px' }}>
              <div style={{ width: 40, height: 4, borderRadius: 2, background: 'rgb(var(--c-veil) / 0.18)' }} />
            </div>

            {matchOptionsSheet === 'menu' && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Match Options</div>
                  <button aria-label="Close match options" onClick={() => setMatchOptionsSheet(null)} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 22, cursor: 'pointer', minWidth: 44, minHeight: 44, flexShrink: 0, lineHeight: 1 }}>×</button>
                </div>

                {/* The scorer page has no site menu; light mode is easier to read in bright sun. */}
                <ThemeToggle label style={{ display: 'flex', alignItems: 'center', width: '100%', padding: '11px 12px', minHeight: 44, marginBottom: 10, borderRadius: 9, background: 'transparent', border: '1px solid var(--border-bright)', color: 'var(--text)', fontSize: 14, fontWeight: 700, cursor: 'pointer' }} />

                {/* Rare, so it lives here rather than on the pad. Off whenever the pad couldn't record a ball. */}
                <button
                  onClick={() => { setShowPenaltyModal(true); setMatchOptionsSheet(null) }}
                  disabled={penaltyOff}
                  style={{ width: '100%', padding: '11px 12px', minHeight: 44, marginBottom: 10, borderRadius: 9, background: 'rgb(var(--c-yellow-2) / 0.08)', border: '1px solid rgb(var(--c-yellow-2) / 0.4)', color: 'var(--gold)', fontSize: 14, fontWeight: 700, cursor: penaltyOff ? 'not-allowed' : 'pointer', textAlign: 'left', opacity: penaltyOff ? 0.4 : 1 }}
                >
                  Penalty runs (5) →
                </button>
                <button
                  onClick={() => { setEndEarlyReason(''); setEndEarlyOtherText(''); setMatchOptionsSheet('end_innings') }}
                  style={{ width: '100%', padding: '11px 12px', minHeight: 44, marginBottom: 10, borderRadius: 9, background: 'rgb(var(--c-orange-soft) / 0.1)', border: '1px solid rgb(var(--c-orange-soft) / 0.45)', color: 'rgb(var(--c-orange-soft))', fontSize: 14, fontWeight: 700, cursor: 'pointer', textAlign: 'left' }}
                >
                  End innings early →
                </button>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
                  <button onClick={() => { setShowDeclareConfirm(true); setMatchOptionsSheet(null) }}
                    style={{ padding: '10px 8px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid rgb(var(--c-blue-mid) / 0.3)', color: 'var(--blue-mid)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                    Declare
                  </button>
                  <button onClick={() => { setShowAbandonFlow(true); setMatchOptionsSheet(null) }}
                    style={{ padding: '10px 8px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid rgb(var(--c-red-brick) / 0.25)', color: 'var(--red)', cursor: 'pointer', fontSize: 13, fontWeight: 600, opacity: 0.8 }}>
                    Abandon
                  </button>
                  <button onClick={() => { setNewOversInput(String(oversPerInnings)); setShowEditFormat(true); setMatchOptionsSheet(null) }}
                    style={{ padding: '10px 8px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid rgb(var(--c-sky) / 0.3)', color: 'var(--sky)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                    Edit overs
                  </button>
                  <button onClick={() => { setShowCorrectBowler(true); setMatchOptionsSheet(null) }}
                    style={{ padding: '10px 8px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid rgb(var(--c-sky) / 0.3)', color: 'var(--sky)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                    Correct bowler
                  </button>
                  <button onClick={() => { setShowInjuryBowler(true); setMatchOptionsSheet(null) }}
                    style={{ padding: '10px 8px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid rgb(var(--c-sky) / 0.3)', color: 'var(--sky)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                    Bowler injured
                  </button>
                  {lastBall && (
                    <button onClick={() => { setCorrectingBall(lastBall); setMatchOptionsSheet(null) }}
                      style={{ padding: '10px 8px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid rgb(var(--c-sky) / 0.3)', color: 'var(--sky)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                      Edit last ball
                    </button>
                  )}
                  {balls.length > 0 && (
                    <button onClick={() => { setShowBallPicker(true); setMatchOptionsSheet(null) }}
                      style={{ padding: '10px 8px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid rgb(var(--c-sky) / 0.3)', color: 'var(--sky)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                      Correct a ball
                    </button>
                  )}
                  {innings?.innings_number === 2 && (
                    <button onClick={() => { void openDlsDialog(); setMatchOptionsSheet(null) }}
                      style={{ padding: '10px 8px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid rgb(var(--c-sky) / 0.3)', color: 'var(--sky)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                      Revise target (DLS)
                    </button>
                  )}
                  {/* Unsynced balls would be stranded on this device once someone else holds the lock. */}
                  <button onClick={() => { setShowHandover(true); setMatchOptionsSheet(null) }} disabled={!!onlineOnlyReason}
                    title={onlineOnlyReason ?? undefined}
                    style={{ padding: '10px 8px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid rgb(var(--c-sky) / 0.3)', color: 'var(--sky)', cursor: onlineOnlyReason ? 'not-allowed' : 'pointer', fontSize: 13, fontWeight: 600, opacity: onlineOnlyReason ? 0.4 : 1 }}>
                    Hand over scoring
                  </button>
                </div>
                <div style={{ fontSize: 11, color: 'var(--dim)', marginBottom: 16 }}>
                  {onlineOnlyReason && <>Undo, corrections, overs/DLS revision, handover, ending or declaring an innings and abandoning: {onlineOnlyReason}</>}
                </div>
              </>
            )}

            {matchOptionsSheet === 'end_innings' && (
              <>
                <div style={{ fontWeight: 700, fontSize: 15, color: 'rgb(var(--c-orange-soft))', marginBottom: 4, paddingTop: 4 }}>End innings early?</div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 14 }}>
                  {state.oversDisplay} ov · {state.wickets} wkts · {state.totalRuns} runs
                </div>
                <div style={{ fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>Reason</div>
                {(['Rain / bad light', 'Opposition conceded', 'Overs reduced (D/L)', 'Other'] as const).map(r => (
                  <button key={r} onClick={() => setEndEarlyReason(r)}
                    style={{ display: 'block', width: '100%', minHeight: 44, textAlign: 'left', padding: '9px 10px', marginBottom: 5, borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 500, background: endEarlyReason === r ? 'rgb(var(--c-orange-soft) / 0.15)' : 'var(--surface)', border: endEarlyReason === r ? '1px solid rgb(var(--c-orange-soft) / 0.55)' : '1px solid var(--border)', color: endEarlyReason === r ? 'rgb(var(--c-orange-soft))' : 'var(--text)' }}>
                    {r}
                  </button>
                ))}
                {endEarlyReason === 'Other' && (
                  <input
                    type="text"
                    aria-label="Reason for ending early" placeholder="Describe reason…"
                    value={endEarlyOtherText}
                    onChange={e => setEndEarlyOtherText(e.target.value)}
                    autoFocus
                    style={{ width: '100%', padding: '8px 10px', marginTop: 2, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, color: 'var(--text)', fontSize: 13, boxSizing: 'border-box' }}
                  />
                )}
                <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                  <button onClick={() => setMatchOptionsSheet('menu')}
                    style={{ flex: 1, padding: '10px', minHeight: 44, borderRadius: 7, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                    ← Back
                  </button>
                  <button onClick={async () => { setMatchOptionsSheet(null); await handleEndInnings(endEarlyReason === 'Other' ? endEarlyOtherText.trim().slice(0, 200) : endEarlyReason) }}
                    disabled={!endEarlyReason || (endEarlyReason === 'Other' && !endEarlyOtherText.trim()) || !!onlineOnlyReason}
                    style={{ flex: 2, padding: '10px', minHeight: 44, borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 700, background: (!endEarlyReason || (endEarlyReason === 'Other' && !endEarlyOtherText.trim())) ? 'rgb(var(--c-orange-soft) / 0.05)' : 'rgb(var(--c-orange-soft) / 0.18)', border: '1px solid rgb(var(--c-orange-soft) / 0.45)', color: 'rgb(var(--c-orange-soft))', opacity: (!endEarlyReason || (endEarlyReason === 'Other' && !endEarlyOtherText.trim())) ? 0.5 : 1 }}>
                    Confirm End
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* DLS revision dialog */}
      {showReviseDlsDialog && innings && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <DialogFrame label="Revise target" onClose={() => setShowReviseDlsDialog(false)} style={{ maxWidth: 360, width: '100%', maxHeight: '100%', overflowY: 'auto', background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 16, padding: 24 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800, color: 'var(--text)', marginBottom: 6 }}>Revise target — rain</div>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16, lineHeight: 1.5 }}>
              Team 1 scored <strong style={{ color: 'var(--text)' }}>{team1Score}</strong> from <strong style={{ color: 'var(--text)' }}>{team1OversAllocated}</strong> overs.
              Enter Team 2&apos;s revised overs allocation.
            </div>
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>Team 2 overs</div>
              <input
                type="number"
                aria-label="Team 2 overs"
                min={1}
                max={match.overs_per_innings}
                value={revisedTeam2Overs}
                onChange={e => setRevisedTeam2Overs(Math.max(1, Math.min(match.overs_per_innings, Number(e.target.value))))}
                style={{ width: 80, padding: '8px 12px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 18, textAlign: 'center' }}
              />
            </div>
            <div style={{ fontSize: 13, marginBottom: 6 }}>
              DLS target (approx.): <strong style={{ color: 'var(--gold)', fontSize: 20, fontFamily: 'var(--font-display)' }}>
                {dlsTarget(team1Score, team1OversAllocated, revisedTeam2Overs)}
              </strong>
            </div>
            <div style={{ fontSize: 11, color: 'var(--dim)', lineHeight: 1.5, marginBottom: 14 }}>
              Worked out from the DLS Standard Edition resource curve. It can differ from the official Professional
              Edition target, so if the umpires give you a target, enter it below.
            </div>
            <div style={{ marginBottom: 18 }}>
              <label htmlFor="manual-target" style={{ fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>Official / agreed target (optional)</label>
              <input id="manual-target" type="number" min={0} inputMode="numeric" value={manualTarget}
                onChange={e => setManualTarget(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder={String(dlsTarget(team1Score, team1OversAllocated, revisedTeam2Overs))}
                style={{ width: 100, padding: '8px 12px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 18, textAlign: 'center' }} />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setShowReviseDlsDialog(false)}
                style={{ flex: 1, padding: '10px', minHeight: 44, borderRadius: 7, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                Cancel
              </button>
              <button disabled={!!onlineOnlyReason} title={onlineOnlyReason ?? undefined} onClick={async () => {
                // A hand-entered target is a plain revision, not a DLS calculation (P2-37).
                const manual = manualTarget === '' ? null : Number(manualTarget)
                const newTarget = manual ?? dlsTarget(team1Score, team1OversAllocated, revisedTeam2Overs)
                const isDls = manual === null
                const r = await runWrite(() => reviseInnings(db, innings.id, { overs: revisedTeam2Overs, target: newTarget, isDls }, lock.sessionId()))
                if (!r.ok) return
                setInnings(prev => prev ? { ...prev, target: newTarget, is_dls: isDls, total_overs_override: revisedTeam2Overs } : prev)
                setManualTarget('')
                setShowReviseDlsDialog(false)
              }}
                style={{ flex: 2, padding: '10px', minHeight: 44, borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 700, background: 'rgb(var(--c-sky) / 0.15)', border: '1px solid rgb(var(--c-sky) / 0.45)', color: 'var(--sky)' }}>
                Apply new target
              </button>
            </div>
          </DialogFrame>
        </div>
      )}

      {/* Declare confirmation modal */}
      {showDeclareConfirm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <DialogFrame label="Declare innings" onClose={() => setShowDeclareConfirm(false)} style={{ maxWidth: 400, width: '100%', maxHeight: '100%', overflowY: 'auto', background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 16, padding: 28, textAlign: 'center' }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, color: 'var(--text)', marginBottom: 8 }}>Declare Innings?</h2>
            <p style={{ color: 'var(--muted)', fontSize: 14, lineHeight: 1.6, marginBottom: 24 }}>
              Current score: {state.totalRuns}/{state.wickets} ({state.oversDisplay} overs).<br />
              The opposition target will be {state.totalRuns + 1}.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => setShowDeclareConfirm(false)}
                style={{ flex: 1, padding: '12px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}
              >
                Cancel
              </button>
              <button
                onClick={() => void handleDeclare()}
                disabled={!!onlineOnlyReason}
                title={onlineOnlyReason ?? undefined}
                style={{ flex: 2, padding: '12px', minHeight: 44, borderRadius: 8, background: 'rgb(var(--c-blue-mid) / 0.15)', border: '1px solid rgb(var(--c-blue-mid))', color: 'rgb(var(--c-blue-mid))', cursor: 'pointer', fontSize: 14, fontWeight: 700 }}
              >
                Declare
              </button>
            </div>
          </DialogFrame>
        </div>
      )}

      {/* Abandon match modal */}
      {showAbandonFlow && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <DialogFrame label="Abandon match" onClose={() => setShowAbandonFlow(false)} style={{ maxWidth: 400, width: '100%', maxHeight: '100%', overflowY: 'auto', background: 'var(--panel)', border: '1px solid rgb(var(--c-red-brick) / 0.4)', borderRadius: 16, padding: 28 }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, color: 'var(--red)', marginBottom: 16 }}>Abandon Match?</h2>
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>Reason</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {['Rain', 'Bad Light', 'Other'].map(reason => (
                  <button
                    key={reason}
                    onClick={() => setAbandonReason(reason)}
                    style={{
                      padding: '10px 14px', minHeight: 44, borderRadius: 8, cursor: 'pointer', fontSize: 14, textAlign: 'left',
                      background: abandonReason === reason ? 'rgb(var(--c-red-brick) / 0.12)' : 'var(--surface)',
                      border: abandonReason === reason ? '1px solid var(--red)' : '1px solid var(--border)',
                      color: abandonReason === reason ? 'var(--red)' : 'var(--text)',
                    }}
                  >
                    {reason}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => { setShowAbandonFlow(false); setAbandonReason('') }}
                style={{ flex: 1, padding: '12px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}
              >
                Cancel
              </button>
              <button
                onClick={() => void handleAbandon()}
                disabled={!abandonReason || !online}
                style={{ flex: 2, padding: '12px', minHeight: 44, borderRadius: 8, background: abandonReason ? 'rgb(var(--c-red-brick) / 0.15)' : 'transparent', border: '1px solid var(--red)', color: 'var(--red)', cursor: abandonReason ? 'pointer' : 'not-allowed', fontSize: 14, fontWeight: 700, opacity: abandonReason ? 1 : 0.4 }}
              >
                Confirm Abandon
              </button>
            </div>
          </DialogFrame>
        </div>
      )}

      {showEditFormat && innings && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <DialogFrame label="Edit match overs" onClose={() => setShowEditFormat(false)} style={{ maxWidth: 380, width: '100%', maxHeight: '100%', overflowY: 'auto', background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 16, padding: 28 }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, color: 'var(--text)', marginBottom: 8 }}>Edit match overs</h2>
            <p style={{ color: 'var(--muted)', fontSize: 13, lineHeight: 1.6, marginBottom: 20 }}>
              Currently set to <strong style={{ color: 'var(--text)' }}>{oversPerInnings} overs</strong>.
              {state.legalBalls > 0 && (
                <> {Math.ceil(state.legalBalls / 6)} over{Math.ceil(state.legalBalls / 6) !== 1 ? 's' : ''} already started — minimum is {Math.ceil(state.legalBalls / 6)}.</>
              )}
            </p>
            <input
              type="number"
              min={Math.max(1, Math.ceil(state.legalBalls / 6))}
              value={newOversInput}
              onChange={e => setNewOversInput(e.target.value)}
              style={{ width: '100%', padding: '10px 14px', marginBottom: 20, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 18, fontWeight: 700, boxSizing: 'border-box', textAlign: 'center' }}
              autoFocus
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => setShowEditFormat(false)}
                style={{ flex: 1, padding: '12px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}
              >
                Cancel
              </button>
              <button
                disabled={!!onlineOnlyReason || (() => {
                  const v = parseInt(newOversInput, 10)
                  return !Number.isInteger(v) || v < Math.max(1, Math.ceil(state.legalBalls / 6)) || v > 100
                })()}
                onClick={async () => {
                  const v = parseInt(newOversInput, 10)
                  const r = await runWrite(() => reviseInnings(db, innings.id, { overs: v }, lock.sessionId()))
                  if (!r.ok) return
                  setInnings(prev => prev ? { ...prev, total_overs_override: v } : prev)
                  setShowEditFormat(false)
                }}
                style={{ flex: 2, padding: '12px', minHeight: 44, borderRadius: 8, background: 'rgb(var(--c-sky) / 0.15)', border: '1px solid var(--sky)', color: 'var(--sky)', cursor: 'pointer', fontSize: 14, fontWeight: 700 }}
              >
                Update overs
              </button>
            </div>
          </DialogFrame>
        </div>
      )}

      {showCorrectBowler && innings && (
        <CorrectOverBowlerModal
          overs={[
            ...state.completedOvers,
            ...(state.currentOverBalls.length > 0 ? [state.currentOverBalls] : []),
          ]}
          fieldingPlayers={fieldingPlayers}
          playerName={playerName}
          onConfirm={correctOverBowler}
          onClose={() => setShowCorrectBowler(false)}
        />
      )}

      {showWicketModal && (
        <WicketModal
          strikerId={effectiveStrikerId ?? ''}
          nonStrikerId={effectiveNonStrikerId ?? effectiveStrikerId ?? ''}
          fieldingPlayers={fieldingPlayers}
          isFreeHit={freeHit}
          playerName={playerName}
          getBallsFaced={(id) => state.batterStats[id]?.balls ?? 0}
          bowlerId={effectiveBowlerId ?? ''}
          onConfirm={async (args) => {
            await submitBall({
              ...args.ballFields,
              dismissal_type: args.dismissalType,
              dismissed_player_id: args.dismissedPlayerId,
              fielder_id: args.fielderId,
              fielder_substitute_name: args.fielderSubstituteName,
              fielder2_id: args.fielder2Id,
              fielder2_substitute_name: args.fielder2SubstituteName,
            })
            setShowWicketModal(false)
          }}
          onClose={() => setShowWicketModal(false)}
        />
      )}

      {showNewBatter && canWrite && (
        <PlayerSelectModal
          purpose="new_batter"
          players={newBatterCandidates}
          playerName={playerName}
          preselectedId={suggestedBatterId}
          subtitle="Next in the order first"
          confirmLabel={name => `Send in ${name}`}
          footer={undoControl}
          excludeIds={[state.currentStrikerId, state.currentNonStrikerId].filter(Boolean) as string[]}
          onSelect={(id) => { setPendingNewBatterId(id); setShowNewBatter(false) }}
          onClose={() => {
            // If a wicket was taken and no replacement chosen, the modal cannot
            // be dismissed — re-open it immediately so scoring stays unblocked.
            if (needsNewBatter) return
            setShowNewBatter(false)
          }}
        />
      )}

      {/* One prompt at a time: when a wicket ends the over, the new batter is chosen first, then the bowler. */}
      {showChangeBowler && canWrite && !showEndInnings && !endInningsBallId && !showNewBatter && !needsNewBatter && (
        <PlayerSelectModal
          purpose="change_bowler"
          players={bowlingCandidates}
          playerName={playerName}
          previousBowlerId={prevBowlerId}
          blocked={bowlerBlocked}
          excludeIds={[]}
          preselectedId={suggestedBowlerId}
          details={bowlerDetails}
          confirmLabel={name => `${name} to bowl`}
          footer={undoControl}
          onSelect={(id) => { setPendingNewBowlerId(id); setShowChangeBowler(false) }}
          onClose={() => setShowChangeBowler(false)}
        />
      )}

      {showInjuryBowler && innings && (
        <PlayerSelectModal
          purpose="change_bowler"
          players={bowlingCandidates}
          playerName={playerName}
          previousBowlerId={prevBowlerId}
          blocked={bowlerBlocked}
          excludeIds={state.currentBowlerId ? [state.currentBowlerId] : []}
          details={bowlerDetails}
          confirmLabel={name => `${name} to bowl`}
          onSelect={(id) => { setPendingNewBowlerId(id); setShowInjuryBowler(false) }}
          onClose={() => setShowInjuryBowler(false)}
        />
      )}

      {correctionModals}

      {showPenaltyModal && innings && (
        <PenaltyModal
          battingTeamName={innings.batting_side === match.our_team_side ? ourName : (match.opponentName ?? 'Opponents')}
          fieldingTeamName={innings.batting_side !== match.our_team_side ? ourName : (match.opponentName ?? 'Opponents')}
          onConfirm={handlePenalty}
          onClose={() => setShowPenaltyModal(false)}
          fieldingDisabledReason={readOnlyReason ?? (online ? null : OFFLINE_HINT)}
        />
      )}

      {pendingAnnotationBallId && professional && (
        <BallAnnotationPanel
          ballId={pendingAnnotationBallId}
          knownBowlingType={pendingAnnotationBowlerId ? (bowlerTypeMap[pendingAnnotationBowlerId] ?? null) : null}
          knownBatterHandedness={pendingAnnotationBatterId ? (batterHandednessMap[pendingAnnotationBatterId] ?? null) : null}
          onPersist={persistAnnotation}
          onAnnotated={(annotation: BallAnnotation, handedness: 'right' | 'left') => {
            if (annotation.bowling_type && pendingAnnotationBowlerId) {
              setBowlerTypeMap(prev => ({ ...prev, [pendingAnnotationBowlerId]: annotation.bowling_type! }))
            }
            if (pendingAnnotationBatterId) {
              setBatterHandednessMap(prev => ({ ...prev, [pendingAnnotationBatterId]: handedness }))
            }
            setPendingAnnotationBallId(null)
            setPendingAnnotationBowlerId(null)
            setPendingAnnotationBatterId(null)
            if (changeBowlerPending) { setChangeBowlerPending(false); setShowChangeBowler(true) }
          }}
          onSkip={(handedness: 'right' | 'left') => {
            if (pendingAnnotationBatterId) {
              setBatterHandednessMap(prev => ({ ...prev, [pendingAnnotationBatterId]: handedness }))
            }
            setPendingAnnotationBallId(null)
            setPendingAnnotationBowlerId(null)
            setPendingAnnotationBatterId(null)
            if (changeBowlerPending) { setChangeBowlerPending(false); setShowChangeBowler(true) }
          }}
        />
      )}

      {showHandover && (
        <HandoverModal
          matchId={match.id}
          currentUserId={currentUserId ?? ''}
          onInitiated={(_id, display) => { setShowHandover(false); setNotice(`Handover offered to ${display}. They have 5 minutes to accept on their device.`) }}
          onLockLost={() => lock.markLost()}
          onClose={() => setShowHandover(false)}
        />
      )}

      {endInningsBallId && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <DialogFrame
            label={innings.innings_number >= 2 ? 'Match over' : 'Innings over'}
            onClose={() => setEndInningsBallId(null)}
            style={{ maxWidth: 400, width: '100%', maxHeight: '100%', overflowY: 'auto', background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 16, padding: 32, textAlign: 'center' }}
          >
            <div style={{ fontSize: 40, marginBottom: 12 }} aria-hidden="true">🏏</div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 22, color: 'var(--text)', marginBottom: 8 }}>
              {innings.innings_number >= 2 ? 'Match Over?' : 'Innings Over?'}
            </h2>
            <p style={{ color: 'var(--muted)', fontSize: 14, lineHeight: 1.6, marginBottom: 24 }}>
              {innings.target != null && state.totalRuns >= innings.target
                ? `Target of ${innings.target} reached — ${state.totalRuns}/${state.wickets}`
                : state.wickets >= allOutWickets(inningsRules)
                ? `All out for ${state.totalRuns}`
                : `Overs complete — ${state.totalRuns}/${state.wickets}`}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center', fontSize: 15, padding: '13px' }}
                disabled={!!onlineOnlyReason}
                title={onlineOnlyReason ?? undefined}
                onClick={async () => {
                  setEndInningsBallId(null)
                  await handleEndInnings()
                }}
              >
                {innings.innings_number >= 2 ? 'Review result' : 'End Innings'}
              </button>
              {onlineOnlyReason && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{onlineOnlyReason}</div>}
              <button
                className="btn"
                style={{ width: '100%', justifyContent: 'center', fontSize: 14, padding: '11px', minHeight: 44, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)' }}
                disabled={!!onlineOnlyReason}
                onClick={async () => {
                  const ballId = endInningsBallId
                  setEndInningsBallId(null)
                  await undoLastBall(ballId)
                }}
              >
                Undo Last Ball
              </button>
              {/* Never trap the scorer (e.g. offline or balls to sync): close it; "End Innings →" stays on the pad. */}
              <button
                className="btn"
                style={{ width: '100%', justifyContent: 'center', fontSize: 14, padding: '11px', minHeight: 44, background: 'transparent', border: 'none', color: 'var(--muted)' }}
                onClick={() => setEndInningsBallId(null)}
              >
                Not yet
              </button>
            </div>
          </DialogFrame>
        </div>
      )}

    </div>
    </>
  )
}

