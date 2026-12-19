import { isDbError } from '@/lib/db/errors'

/** Errors that mean the script is wrong, not that the site is slow. */
export const LOGIC_CODES = ['INVALID_BALL', 'SEQUENCE_CONFLICT', 'NOT_LOCK_HOLDER', 'INVALID_INPUT', 'INVALID_TRANSITION'] as const
export const isLogicError = (e: unknown) => LOGIC_CODES.some(code => isDbError(e, code))

/** A request that has not answered in time counts as failed (supabase-js has no timeout of its own). */
export const REQUEST_TIMEOUT_MS = 10_000

export function withTimeout<T>(p: PromiseLike<T>, ms: number = REQUEST_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms)
    Promise.resolve(p).then(v => { clearTimeout(timer); resolve(v) }, e => { clearTimeout(timer); reject(e) })
  })
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Runs a write, retrying once after 1 s on anything but a logic error (as a scorer's phone would). */
export async function retryTransient<T>(fn: () => Promise<T>, waitMs = 1000): Promise<T> {
  try {
    return await withTimeout(fn())
  } catch (e) {
    if (isLogicError(e)) throw e
    await sleep(waitMs)
    return withTimeout(fn())
  }
}
