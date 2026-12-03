/** `YYYY-MM-DD` inputs (browser local time) to the RPC's timestamptz bounds; `to` is inclusive of its whole day. */
export function dateBounds(from: string, to: string): { from_ts?: string; to_ts?: string } {
  const out: { from_ts?: string; to_ts?: string } = {}
  const parse = (s: string, h: number, m: number, sec: number, ms: number) => {
    const [y, mo, d] = s.split('-').map(Number)
    if (!y || !mo || !d) return undefined
    return new Date(y, mo - 1, d, h, m, sec, ms).toISOString()
  }
  if (from) out.from_ts = parse(from, 0, 0, 0, 0)
  if (to) out.to_ts = parse(to, 23, 59, 59, 999)
  return out
}

export type ActorResolution = { kind: 'none' } | { kind: 'found'; id: string } | { kind: 'unknown' }

/** An actor typed/picked as an account email (case-insensitive) or a raw user id. */
export function resolveActor(input: string, accounts: { id: string; email: string | null }[]): ActorResolution {
  const q = input.trim().toLowerCase()
  if (!q) return { kind: 'none' }
  const hit = accounts.find(a => a.id.toLowerCase() === q || (a.email ?? '').toLowerCase() === q)
  return hit ? { kind: 'found', id: hit.id } : { kind: 'unknown' }
}
