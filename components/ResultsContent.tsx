'use client'
import TeamFilter, { teamOptions } from '@/components/TeamFilter'
import { listPublicTeams, type PublicTeam } from '@/lib/db/club'
import { matchLabel } from '@/lib/cricket/match-label'
import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { createBrowserDb } from '@/lib/supabase/browser'
import { listResults, type MatchWithRefs } from '@/lib/db/cricket'
import { useClub } from '@/components/layout/SessionProvider'
import LiveNowStrip from '@/components/LiveNowStrip'

type Category = 'all' | 'senior' | 'junior'

function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function ResultsContent({ initialCategory = 'all', initialTeam = '' }: { initialCategory?: Category; initialTeam?: string }) {
  const [allResults, setAllResults] = useState<MatchWithRefs[]>([])
  const [category, setCategory] = useState<Category>(initialCategory)
  const [teams, setTeams] = useState<PublicTeam[]>([])
  const [teamId, setTeamId] = useState(initialTeam)
  const [loading, setLoading] = useState(true)
  const club = useClub()

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const db = createBrowserDb()
        // Without the list there is no filter; the matches still show.
        const teamRows = listPublicTeams(db).catch(() => [])
        const all: MatchWithRefs[] = []
        for (let page = 0; page < 20; page++) {
          const rows = await listResults(db, { page })
          all.push(...rows)
          if (rows.length < 100) break
        }
        const loadedTeams = await teamRows
        if (!cancelled) { setAllResults(all); setTeams(loadedTeams) }
      } catch {
        if (!cancelled) setAllResults([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [])

  const options = useMemo(() => teamOptions(teams, category, new Set(allResults.map(m => m.team.id)), initialTeam), [teams, category, allResults, initialTeam])
  // A team that is gone (merged, or an old link), or of the other category, narrows nothing.
  const chosen = options.find(t => t.id === teamId)?.id ?? ''
  const results = useMemo(() =>
    allResults.filter((m: MatchWithRefs) => (category === 'all' || m.team.category === category) && (!chosen || m.team.id === chosen)),
    [allResults, category, chosen]
  )

  return (
    <>
      <style>{`
        .results-page { padding-top: var(--nav-h); min-height: 100vh; }
        .results-body { padding: 32px 0 80px; }

        .cat-filter { display: flex; gap: 8px; margin-bottom: 28px; flex-wrap: wrap; }
        .cat-btn {
          padding: 8px 18px; border-radius: 20px;
          border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          background: transparent; color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)));
          font-family: 'Outfit', sans-serif; font-size: 13px; font-weight: 600;
          cursor: pointer; transition: all 0.15s; min-height: 38px;
          touch-action: manipulation; display: flex; align-items: center; gap: 6px;
        }
        .cat-btn:hover { border-color: rgb(var(--c-blue-mid) / 0.4); color: rgb(var(--c-ink-soft) / calc(0.85 * var(--ink-k))); }
        .cat-btn.active-all    { background: rgba(37,99,235,0.18); border-color: rgb(var(--c-blue-mid) / 0.5); color: rgb(var(--c-ink-soft)); }
        .cat-btn.active-senior { background: rgba(37,99,235,0.18); border-color: rgb(var(--c-blue-mid) / 0.5); color: rgb(var(--c-ink-soft)); }
        .cat-btn.active-junior { background: rgb(var(--c-emerald) / 0.15); border-color: rgb(var(--c-emerald) / 0.4); color: rgb(var(--c-emerald-soft)); }
        .cat-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
        .cat-dot-senior { background: rgb(var(--c-blue-mid)); }
        .cat-dot-junior { background: rgb(var(--c-emerald)); }

        .result-card {
          background: rgb(var(--c-card) / 0.7); border: 1px solid rgb(var(--c-blue-mid) / 0.12);
          border-radius: 12px; margin-bottom: 10px;
          display: flex; overflow: hidden; text-decoration: none;
          transition: border-color 0.2s, background 0.2s, transform 0.15s; position: relative;
        }
        .result-card::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.2), transparent);
        }
        .result-card:hover { border-color: rgb(var(--c-blue-bright) / 0.3); background: rgba(37,99,235,0.07); transform: translateX(3px); }
        .result-accent { width: 4px; background: linear-gradient(180deg, #0ea5e9, rgb(var(--c-indigo))); flex-shrink: 0; }
        .result-accent-junior { background: linear-gradient(180deg, rgb(var(--c-emerald)), rgb(var(--c-indigo))); }

        .result-body {
          flex: 1; padding: 16px 20px; min-width: 0;
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
        }
        .result-left { flex: 1; min-width: 0; }
        .result-teams {
          font-family: 'Syne', sans-serif; font-size: 16px; font-weight: 800;
          color: rgb(var(--c-ink)); margin-bottom: 5px; letter-spacing: -0.02em;
          display: flex; align-items: center; gap: 7px; flex-wrap: wrap;
        }
        .result-vs {
          font-family: 'Outfit', sans-serif; font-size: 10px; font-weight: 600;
          color: rgb(var(--c-sky)); padding: 2px 6px; border-radius: 4px;
          background: rgb(var(--c-sky) / 0.1); border: 1px solid rgb(var(--c-sky) / 0.2); flex-shrink: 0;
        }
        .result-meta {
          font-family: 'Outfit', sans-serif; font-size: 11px; color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
          display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
        }
        .result-meta-sep { width: 2px; height: 2px; border-radius: 50%; background: currentColor; }
        .result-right { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex-shrink: 0; }
        .result-outcome {
          font-family: 'Outfit', sans-serif; font-size: 11px; font-weight: 600;
          color: rgb(var(--c-sky)); padding: 3px 9px; border-radius: 5px;
          background: rgb(var(--c-sky) / 0.08); border: 1px solid rgb(var(--c-sky) / 0.2);
          max-width: 150px; text-align: right; word-break: break-word;
        }
        .format-pill {
          padding: 3px 8px; border-radius: 5px;
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.12em; text-transform: uppercase; white-space: nowrap;
        }
        .format-t20 { background: rgba(37,99,235,0.12); border: 1px solid rgb(var(--c-blue-mid) / 0.25); color: rgb(var(--c-ink-soft)); }
        .format-od  { background: rgb(var(--c-gold) / 0.1); border: 1px solid rgb(var(--c-gold) / 0.2); color: rgb(var(--c-amber)); }
        .team-pill {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.12em; text-transform: uppercase;
          padding: 2px 7px; border-radius: 4px; white-space: nowrap;
        }
        .team-pill-senior { background: rgba(37,99,235,0.1); color: rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k))); border: 1px solid rgb(var(--c-blue-mid) / 0.15); }
        .team-pill-junior { background: rgb(var(--c-emerald) / 0.1); color: rgb(var(--c-emerald-soft)); border: 1px solid rgb(var(--c-emerald) / 0.2); }

        .empty-page { padding: 60px 0; text-align: center; }
        .empty-page-title {
          font-family: 'Syne', sans-serif; font-size: 22px; font-weight: 800;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k))); margin-bottom: 10px;
        }
        .empty-page p { font-family: 'Outfit', sans-serif; font-size: 14px; color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k))); }

        @media (max-width: 480px) {
          .result-body { flex-direction: column; align-items: flex-start; padding: 12px 16px; gap: 8px; }
          .result-right { flex-direction: row; align-items: center; flex-wrap: wrap; gap: 6px; }
          .result-teams { font-size: 14px; }
          .result-outcome { max-width: none; text-align: left; }
        }
      `}</style>

      <div className="results-page">
        <div className="page-hero">
          <div className="container">
            <div className="section-label">Match History</div>
            <h1>Results</h1>
            <p style={{ marginTop: 12, fontSize: 15 }}>Full scorecards from every completed match.</p>
          </div>
        </div>

        <div className="container results-body">
          <LiveNowStrip />
          <div className="cat-filter">
            {(['all', 'senior', 'junior'] as Category[]).map(c => (
              <button
                key={c}
                className={`cat-btn${category === c ? ` active-${c}` : ''}`}
                onClick={() => setCategory(c)}
              >
                {c !== 'all' && <span className={`cat-dot cat-dot-${c}`} />}
                {c === 'all' ? 'All Results' : c === 'senior' ? 'Senior' : 'Junior'}
              </button>
            ))}
          </div>
          <TeamFilter options={options} value={chosen} onChange={setTeamId} />

          {loading ? (
            <div className="empty-page"><p>Loading results…</p></div>
          ) : results.length === 0 ? (
            <div className="empty-page">
              <div className="empty-page-title">No results yet</div>
              <p>Results will appear here once matches are completed.</p>
            </div>
          ) : (
            results.map((m: MatchWithRefs) => {
              const isJunior = m.team.category === 'junior'
              return (
                <Link key={m.id} href={`/results/${m.id}`} className="result-card">
                  <div className={`result-accent${isJunior ? ' result-accent-junior' : ''}`} />
                  <div className="result-body">
                    <div className="result-left">
                      <div className="result-teams">
                        {club.shortName}
                        <span className="result-vs">vs</span>
                        {m.opponent?.canonical_name ?? 'Unknown'}
                      </div>
                      <div className="result-meta">
                        {formatDate(m.match_date)}
                        {m.ground?.name && <><span className="result-meta-sep" />{m.ground.name}</>}
                        <span className="result-meta-sep" />{matchLabel(m)}
                      </div>
                    </div>
                    <div className="result-right">
                      <span className={`format-pill ${m.match_format === 't20' ? 'format-t20' : 'format-od'}`}>
                        {m.match_format === 't20' ? 'T20' : `${m.overs_per_innings ?? '?'} ov`}
                      </span>
                      {m.result_text && <div className="result-outcome">{m.result_text}</div>}
                      {category === 'all' && (
                        <span className={`team-pill team-pill-${isJunior ? 'junior' : 'senior'}`}>
                          {isJunior ? 'Junior' : 'Senior'}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              )
            })
          )}
        </div>
      </div>
    </>
  )
}
