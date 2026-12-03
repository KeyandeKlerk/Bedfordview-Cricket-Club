import { DbError } from './errors'

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string }

/**
 * Server-action failure mapping: DbErrors carry user-safe copy; anything else is logged server-side
 * and returned as a generic message so raw errors never reach the client.
 */
export function actionFailure(
  e: unknown,
  log: (...a: unknown[]) => void = console.error,
  opts: { exposeDetail?: boolean } = {},
): { ok: false; error: string } {
  // exposeDetail: only for admin-only actions whose detail is deliberately authored/safe (e.g. invite rejections).
  if (e instanceof DbError) return { ok: false, error: opts.exposeDetail && e.code === 'INVALID_INPUT' && e.detail ? e.detail : e.message }
  log('server action failed', e)
  return { ok: false, error: 'Something went wrong' }
}
