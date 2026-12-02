import { DbError } from './errors'

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string }

/**
 * Server-action failure mapping: DbErrors carry user-safe copy; anything else is logged server-side
 * and returned as a generic message so raw errors never reach the client.
 */
export function actionFailure(e: unknown, log: (...a: unknown[]) => void = console.error): { ok: false; error: string } {
  if (e instanceof DbError) return { ok: false, error: e.message }
  log('server action failed', e)
  return { ok: false, error: 'Something went wrong' }
}
