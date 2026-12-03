export const DB_ERROR_CODES = [
  'NOT_AUTHENTICATED', 'FORBIDDEN', 'CLUB_SUSPENDED', 'FEATURE_DISABLED', 'RATE_LIMITED',
  'NOT_FOUND', 'INVALID_INPUT', 'LAST_ADMIN', 'INVALID_TRANSITION', 'DEADLINE_PASSED',
  'NOT_LOCK_HOLDER', 'LOCK_HELD', 'SEQUENCE_CONFLICT', 'INNINGS_NOT_IN_PROGRESS',
  'INVALID_BALL', 'MATCH_STARTED', 'MATCH_COMPLETED', 'MEMBERSHIP_REQUIRED', 'CLAIM_EXISTS',
  'IN_USE', 'UNKNOWN',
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
    if (o.code === 'PGRST116') return new DbError('NOT_FOUND', detail)
    if (o.code === '23505') return new DbError('INVALID_INPUT', detail ?? 'already exists')
    if (o.code === '23503') return new DbError('IN_USE', detail ?? (message || undefined))
    if (o.code === '23514' || o.code === '22P02' || o.code === '23502') return new DbError('INVALID_INPUT', detail ?? (message || undefined))
    if (o.status === 401 || o.name === 'AuthSessionMissingError') return new DbError('NOT_AUTHENTICATED', message || undefined)
    return new DbError('UNKNOWN', detail ?? (message || undefined))
  }
  return new DbError('UNKNOWN', typeof e === 'string' ? e : undefined)
}

export function unwrap<T>(r: { data: T | null; error: unknown }): T {
  if (r.error) throw toDbError(r.error)
  return r.data as T
}
