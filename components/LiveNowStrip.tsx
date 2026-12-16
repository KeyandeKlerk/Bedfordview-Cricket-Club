'use client'
import { matchLabel } from '@/lib/cricket/match-label'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createBrowserDb } from '@/lib/supabase/browser'
import { listLiveMatches, type MatchWithRefs } from '@/lib/db/cricket'
import { useClub } from '@/components/layout/SessionProvider'

/**
 * Matches in progress (or at the innings break) leave /fixtures (upcoming only) and are not yet on /results
 * (completed only); this strip keeps them findable from both pages (and a team's own from its page), linking to the live scorecard.
 */
export default function LiveNowStrip({ teamId }: { teamId?: string }) {
  const club = useClub()
  const [live, setLive] = useState<MatchWithRefs[]>([])

  useEffect(() => {
    let cancelled = false
    const load = () => listLiveMatches(createBrowserDb())
      .then((rows) => { if (!cancelled) setLive(rows.map((r) => r.match).filter((m) => !teamId || m.team.id === teamId)) })
      .catch(() => { /* the strip is optional; the page itself still renders */ })
    load()
    const t = setInterval(load, 60_000)
    return () => { cancelled = true; clearInterval(t) }
  }, [teamId])

  if (live.length === 0) return null
  return (
    <section aria-label="Live now" className="live-now">
      <style>{`
        .live-now { display: grid; gap: 8px; margin: 0 0 20px; }
        .live-now-card {
          display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-radius: 10px;
          border: 1px solid rgb(var(--c-red) / 0.4); background: rgb(var(--c-red) / 0.08); color: inherit; text-decoration: none;
        }
        .live-now-card:hover { border-color: rgb(var(--c-red) / 0.7); }
        .live-now-card:focus-visible { outline: 2px solid rgb(var(--c-sky)); outline-offset: 2px; }
        .live-now-badge { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; color: rgb(var(--c-red-bright)); display: inline-flex; align-items: center; gap: 6px; }
        .live-now-dot { width: 8px; height: 8px; border-radius: 50%; background: rgb(var(--c-red)); }
        .live-now-teams { flex: 1; font-weight: 600; min-width: 0; }
        .live-now-comp { display: block; font-size: 12px; font-weight: 400; color: var(--muted); margin-top: 2px; }
        .live-now-cta { font-size: 13px; color: var(--muted); white-space: nowrap; }
      `}</style>
      {live.map((m) => (
        <Link key={m.id} href={`/matches/${m.id}`} className="live-now-card">
          <span className="live-now-badge"><span className="live-now-dot" aria-hidden="true" />{m.status === 'innings_break' ? 'INNINGS BREAK' : 'LIVE'}</span>
          <span className="live-now-teams">
            {club.name} v {m.opponent?.canonical_name ?? 'Opposition'}
            <span className="live-now-comp">{matchLabel(m)}</span>
          </span>
          <span className="live-now-cta">Follow live →</span>
        </Link>
      ))}
    </section>
  )
}
