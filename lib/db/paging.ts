import { DbError } from './errors'
import type { DbErrorCode } from './errors'

export const PAGE_SIZE = 100

export type PageOpts = { page?: number }

/** Inclusive [from, to] for PostgREST `.range()`; page is 0-based. */
export function pageRange(opts?: PageOpts, size = PAGE_SIZE): [number, number] {
  const page = Math.max(0, Math.floor(opts?.page ?? 0))
  return [page * size, page * size + size - 1]
}

/**
 * RLS turns a forbidden UPDATE/DELETE into "0 rows affected" rather than an error.
 * Surface that as a DbError so callers never mistake it for success.
 */
export function firstRow<T>(rows: T[] | null, code: DbErrorCode = 'FORBIDDEN'): T {
  const row = rows?.[0]
  if (!row) throw new DbError(code)
  return row
}
