import type { Db } from '../types'

export type Call = { table: string; ops: [string, unknown[]][] }

/**
 * A chainable, thenable stand-in for a PostgREST query builder: every method call is recorded and awaiting
 * resolves to `respond(call)`. Enough to test how lib/db builds queries and maps results.
 */
export function fakeDb(respond: (c: Call) => unknown, extra: Record<string, unknown> = {}) {
  const calls: Call[] = []
  const builder = (call: Call): unknown => {
    const p: object = new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === 'then') {
          const r = Promise.resolve(respond(call))
          return r.then.bind(r)
        }
        return (...args: unknown[]) => {
          call.ops.push([String(prop), args])
          return p
        }
      },
    })
    return p
  }
  const db = {
    from(table: string) {
      const call: Call = { table, ops: [] }
      calls.push(call)
      return builder(call)
    },
    ...extra,
  }
  return { db: db as unknown as Db, calls }
}

export const opsOf = (c: Call, name: string) => c.ops.filter(([n]) => n === name).map(([, a]) => a)
