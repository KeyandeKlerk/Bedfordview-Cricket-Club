export const DB_ERROR_CODES = [
  'NOT_AUTHENTICATED', 'FORBIDDEN', 'CLUB_SUSPENDED', 'FEATURE_DISABLED', 'RATE_LIMITED',
  'NOT_FOUND', 'INVALID_INPUT', 'LAST_ADMIN', 'INVALID_TRANSITION', 'DEADLINE_PASSED',
  'NOT_LOCK_HOLDER', 'LOCK_HELD', 'SEQUENCE_CONFLICT', 'INNINGS_NOT_IN_PROGRESS',
  'INVALID_BALL', 'MATCH_STARTED', 'MATCH_COMPLETED', 'MEMBERSHIP_REQUIRED', 'CLAIM_EXISTS',
  'IN_USE', 'DUPLICATE_NAME', 'AMOUNT_MISMATCH', 'NOT_YOUR_TEAM', 'UNKNOWN',
] as const

export type DbErrorCode = (typeof DB_ERROR_CODES)[number]

/** Account deletion: the re-entered password did not match. */
export const WRONG_PASSWORD = 'That password is not correct.'

const MESSAGES: Record<DbErrorCode, string> = {
  NOT_AUTHENTICATED: 'Please sign in to continue.',
  FORBIDDEN: "You don't have permission to do that.",
  CLUB_SUSPENDED: 'The club is currently suspended, so changes are disabled.',
  FEATURE_DISABLED: 'This feature is not enabled for the club.',
  RATE_LIMITED: 'Too many attempts. Please wait a moment and try again.',
  NOT_FOUND: "We couldn't find what you were looking for.",
  INVALID_INPUT: 'Some of the information provided is not valid. Please check it and try again.',
  LAST_ADMIN: 'The club must always have at least one administrator.',
  INVALID_TRANSITION: "That change isn't allowed from the current status.",
  DEADLINE_PASSED: 'The deadline for this has passed.',
  NOT_LOCK_HOLDER: 'Another scorer has taken over scoring for this match. You are now in read-only mode.',
  LOCK_HELD: 'Another scorer is currently scoring this match.',
  SEQUENCE_CONFLICT: 'The scorebook has changed since you last synced. Refreshing.',
  INNINGS_NOT_IN_PROGRESS: 'This innings is not in progress.',
  INVALID_BALL: 'That delivery is not valid for the current state of the innings.',
  MATCH_STARTED: "This can't be changed because the match has already started.",
  MATCH_COMPLETED: "This can't be changed because the match is complete.",
  MEMBERSHIP_REQUIRED: 'An active club membership is required.',
  CLAIM_EXISTS: 'This player profile has already been claimed.',
  IN_USE: "This item is still in use and can't be removed.",
  DUPLICATE_NAME: 'There is already a player with that name on this list.',
  AMOUNT_MISMATCH: "The amount received doesn't match the order total. Add a note explaining the difference.",
  NOT_YOUR_TEAM: 'You can only do this for a team you coach. An admin chooses who coaches each team.',
  UNKNOWN: 'Something went wrong. Please try again.',
}

export class DbError extends Error {
  code: DbErrorCode
  detail?: string
  constructor(code: DbErrorCode, detail?: string) {
    super(userMessage(code))
    this.name = 'DbError'
    this.code = code
    this.detail = detail
  }
}

export function userMessage(code: DbErrorCode): string {
  return MESSAGES[code] ?? MESSAGES.UNKNOWN
}

export function isDbError(e: unknown, code?: DbErrorCode): e is DbError {
  return e instanceof DbError && (code === undefined || e.code === code)
}

const KNOWN = new Set<string>(DB_ERROR_CODES)

/** Maps a PostgrestError / AuthError / anything to a DbError. */
export function toDbError(e: unknown): DbError {
  if (e instanceof DbError) return e
  if (e && typeof e === 'object') {
    const o = e as { code?: unknown; message?: unknown; details?: unknown; status?: unknown; name?: unknown }
    const detail = typeof o.details === 'string' ? o.details : undefined
    const message = typeof o.message === 'string' ? o.message.trim() : ''
    if (o.code === 'P0001' && KNOWN.has(message)) return new DbError(message as DbErrorCode, detail)
    if (o.code === '42501') return new DbError('FORBIDDEN', detail ?? (message || undefined))
    // PGRST116: `.single()` matched zero rows (NOT_FOUND) or more than one (a data/query bug, not "missing").
    if (o.code === 'PGRST116') {
      const n = Number(/contains (\d+) rows?/i.exec(detail ?? '')?.[1] ?? 0)
      return n > 1 ? new DbError('UNKNOWN', 'multiple rows returned') : new DbError('NOT_FOUND', detail)
    }
    // 23505: the Postgres detail is `Key (col)=(value) already exists.` and must never reach the user.
    if (o.code === '23505') return new DbError('INVALID_INPUT', 'already exists')
    if (o.code === '23503') return new DbError('IN_USE', detail ?? (message || undefined))
    if (o.code === '23514' || o.code === '22P02' || o.code === '23502') return new DbError('INVALID_INPUT', detail ?? (message || undefined))
    if (o.status === 401 || o.name === 'AuthSessionMissingError') return new DbError('NOT_AUTHENTICATED', message || undefined)
    return new DbError('UNKNOWN', detail ?? (message || undefined))
  }
  return new DbError('UNKNOWN', typeof e === 'string' ? e : undefined)
}

type AnyResult = { data: unknown; error: unknown }

/**
 * Throws a DbError on failure; otherwise returns the success branch's `data` exactly as typed
 * (`Row | null` for `maybeSingle()`, nothing for void RPCs; never a silently-cast null).
 */
export function unwrap<R extends AnyResult>(r: R): Extract<R, { error: null }>['data'] {
  if (r.error) throw toDbError(r.error)
  return r.data as Extract<R, { error: null }>['data']
}

/** For reads that may legitimately find nothing (`maybeSingle()`, nullable RPC results): `null` is explicit in the type. */
export function unwrapMaybe<R extends AnyResult>(r: R): NonNullable<Extract<R, { error: null }>['data']> | null {
  if (r.error) throw toDbError(r.error)
  return (r.data ?? null) as NonNullable<Extract<R, { error: null }>['data']> | null
}

/** For `select(..., { count: 'exact', head: true })` queries: throws on error, otherwise the count (0 when absent). */
export function unwrapCount(r: { count: number | null; error: unknown }): number {
  if (r.error) throw toDbError(r.error)
  return r.count ?? 0
}
