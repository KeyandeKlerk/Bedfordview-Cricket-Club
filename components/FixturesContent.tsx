'use client'
import TeamFilter, { teamOptions } from '@/components/TeamFilter'
import { listPublicTeams, type PublicTeam } from '@/lib/db/club'
import { matchLabel } from '@/lib/cricket/match-label'
import { useEffect, useState, useMemo } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { listFixtures, type MatchWithRefs } from '@/lib/db/cricket'
import { useClub } from '@/components/layout/SessionProvider'
import LiveNowStrip from '@/components/LiveNowStrip'
import FixtureActions from '@/components/share/FixtureActions'
import SubscribeCalendar from '@/components/share/SubscribeCalendar'

type Category = 'all' | 'senior' | 'junior'

function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-ZA', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  })
}
function formatTime(d: string) {
  return new Date(d).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })
}

export default function FixturesContent({ initialCategory = 'all', initialTeam = '' }: { initialCategory?: Category; initialTeam?: string }) {
  const [allFixtures, setAllFixtures] = useState<MatchWithRefs[]>([])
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
          const rows = await listFixtures(db, { page })
          all.push(...rows)
          if (rows.length < 100) break
        }
        const loadedTeams = await teamRows
        if (!cancelled) { setAllFixtures(all); setTeams(loadedTeams) }
      } catch {
        if (!cancelled) setAllFixtures([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [])

  const options = useMemo(() => teamOptions(teams, category, new Set(allFixtures.map(m => m.team.id)), initialTeam), [teams, category, allFixtures, initialTeam])
  // A team that is gone (merged, or an old link), or of the other category, narrows nothing.
  const chosen = options.find(t => t.id === teamId)?.id ?? ''
  const fixtures = useMemo(() =>
    allFixtures.filter((m: MatchWithRefs) => (category === 'all' || m.team.category === category) && (!chosen || m.team.id === chosen)),
    [allFixtures, category, chosen]
  )

  const grouped = useMemo(() => {
    const g: Record<string, MatchWithRefs[]> = {}
    fixtures.forEach((m: MatchWithRefs) => {
      const month = new Date(m.match_date).toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' })
      if (!g[month]) g[month] = []
      g[month].push(m)
    })
    return g
  }, [fixtures])

  return (
    <>
      <style>{`
        .fixtures-page { padding-top: var(--nav-h); min-height: 100vh; }
        .fixtures-body { padding: 32px 0 80px; }

        .cat-filter {
          display: flex; gap: 8px; margin-bottom: 32px; flex-wrap: wrap;
        }
        .cat-btn {
          padding: 8px 18px; border-radius: 20px;
          border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          background: transparent; color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)));
          font-family: 'Outfit', sans-serif; font-size: 13px; font-weight: 600;
          cursor: pointer; transition: all 0.15s; min-height: 38px;
          touch-action: manipulation; display: flex; align-items: center; gap: 6px;
        }
        .cat-btn:hover { border-color: rgb(var(--c-blue-mid) / 0.4); color: rgb(var(--c-ink-soft) / calc(0.85 * var(--ink-k))); }
        .cat-btn.active-all  { background: rgba(37,99,235,0.18); border-color: rgb(var(--c-blue-mid) / 0.5); color: rgb(var(--c-ink-soft)); }
        .cat-btn.active-senior { background: rgba(37,99,235,0.18); border-color: rgb(var(--c-blue-mid) / 0.5); color: rgb(var(--c-ink-soft)); }
        .cat-btn.active-junior { background: rgb(var(--c-emerald) / 0.15); border-color: rgb(var(--c-emerald) / 0.4); color: rgb(var(--c-emerald-soft)); }
        .cat-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
        .cat-dot-senior { background: rgb(var(--c-blue-mid)); }
        .cat-dot-junior { background: rgb(var(--c-emerald)); }

        .month-group { margin-bottom: 48px; }
        .month-label {
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.25em; text-transform: uppercase;
          color: rgb(var(--c-sky)); margin-bottom: 14px;
          display: flex; align-items: center; gap: 12px;
        }
        .month-label::after {
          content: ''; flex: 1; height: 1px;
          background: linear-gradient(90deg, rgb(var(--c-blue-mid) / 0.2), transparent);
        }

        .fixture-card {
          background: rgb(var(--c-card) / 0.7);
          border: 1px solid rgb(var(--c-blue-mid) / 0.12);
          border-radius: 12px; margin-bottom: 10px;
          display: flex; overflow: hidden;
          transition: border-color 0.2s, background 0.2s, transform 0.15s;
          position: relative;
        }
        .fixture-card::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.25), transparent);
        }
        .fixture-card:hover { border-color: rgb(var(--c-blue-bright) / 0.3); background: rgba(37,99,235,0.07); transform: translateY(-1px); }
        .fixture-accent { width: 4px; background: linear-gradient(180deg, #2563eb, rgb(var(--c-sky))); flex-shrink: 0; }
        .fixture-accent-junior { background: linear-gradient(180deg, rgb(var(--c-emerald)), rgb(var(--c-emerald-bright))); }

        .fixture-body {
          flex: 1; padding: 18px 20px; min-width: 0;
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
        }
        .fixture-left { flex: 1; min-width: 0; }
        .fixture-teams {
          font-family: 'Syne', sans-serif; font-size: 17px; font-weight: 800;
          color: rgb(var(--c-ink)); margin-bottom: 8px; letter-spacing: -0.02em;
          display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
        }
        .fixture-vs {
          font-family: 'Outfit', sans-serif; font-size: 11px; font-weight: 600;
          color: rgb(var(--c-sky)); padding: 2px 7px; border-radius: 4px;
          background: rgb(var(--c-sky) / 0.1); border: 1px solid rgb(var(--c-sky) / 0.2);
          flex-shrink: 0;
        }
        .fixture-meta { display: flex; gap: 14px; flex-wrap: wrap; }
        .fixture-meta-item {
          display: flex; align-items: center; gap: 5px;
          font-family: 'Outfit', sans-serif; font-size: 12px; color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)));
        }
        .fixture-right { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex-shrink: 0; }
        .format-badge {
          padding: 4px 10px; border-radius: 6px;
          font-family: 'Outfit', sans-serif; font-size: 10px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase; white-space: nowrap;
        }
        .format-t20 { background: rgba(37,99,235,0.15); border: 1px solid rgb(var(--c-blue-mid) / 0.3); color: rgb(var(--c-ink-soft)); }
        .format-od  { background: rgb(var(--c-gold) / 0.1); border: 1px solid rgb(var(--c-gold) / 0.25); color: rgb(var(--c-amber)); }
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
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k))); margin-bottom: 10px; letter-spacing: -0.01em;
        }
        .empty-page p { font-family: 'Outfit', sans-serif; font-size: 14px; color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k))); }

        @media (max-width: 480px) {
          .fixture-body { flex-direction: column; align-items: flex-start; padding: 14px 16px; gap: 10px; }
          .fixture-right { flex-direction: row; align-items: center; gap: 8px; }
          .fixture-teams { font-size: 15px; }
          .fixture-meta { gap: 8px; }
          .fixture-meta-item { font-size: 11px; }
        }
      `}</style>

      <div className="fixtures-page">
        <div className="page-hero">
          <div className="container">
            <div className="section-label">Schedule</div>
            <h1>Fixtures</h1>
            <p style={{ marginTop: 12, fontSize: 15 }}>Upcoming matches for {club.name}.</p>
          </div>
        </div>

        <div className="container fixtures-body">
          <LiveNowStrip />
          <div className="cat-filter">
            {(['all', 'senior', 'junior'] as Category[]).map(c => (
              <button
                key={c}
                className={`cat-btn${category === c ? ` active-${c}` : ''}`}
                onClick={() => setCategory(c)}
              >
                {c !== 'all' && <span className={`cat-dot cat-dot-${c}`} />}
                {c === 'all' ? 'All Fixtures' : c === 'senior' ? 'Senior' : 'Junior'}
              </button>
            ))}
          </div>
          <TeamFilter options={options} value={chosen} onChange={setTeamId} />

          <SubscribeCalendar filter={chosen ? { team: chosen } : category === 'all' ? undefined : { category }} />

          {loading ? (
            <div className="empty-page"><p>Loading fixtures…</p></div>
          ) : Object.keys(grouped).length === 0 ? (
            <div className="empty-page">
              <div className="empty-page-title">No fixtures scheduled</div>
              <p>Check back soon for upcoming matches.</p>
            </div>
          ) : (
            Object.entries(grouped).map(([month, ms]) => (
              <div key={month} className="month-group">
                <div className="month-label">{month}</div>
                {ms.map((m: MatchWithRefs) => {
                  const isJunior = m.team.category === 'junior'
                  return (
                    <div key={m.id} className="fixture-card">
                      <div className={`fixture-accent${isJunior ? ' fixture-accent-junior' : ''}`} />
                      <div className="fixture-body">
                        <div className="fixture-left">
                          <div className="fixture-teams">
                            {club.shortName}
                            <span className="fixture-vs">vs</span>
                            {m.opponent?.canonical_name ?? 'TBC'}
                          </div>
                          <div className="fixture-meta">
                            <span className="fixture-meta-item">📅 {formatDate(m.match_date)}</span>
                            <span className="fixture-meta-item">🕐 {formatTime(m.match_date)}</span>
                            {m.ground?.name && <span className="fixture-meta-item">📍 {m.ground.name}</span>}
                            <span className="fixture-meta-item">🏆 {matchLabel(m)}</span>
                          </div>
                          <FixtureActions match={m} />
                        </div>
                        <div className="fixture-right">
                          <span className={`format-badge ${m.match_format === 't20' ? 'format-t20' : 'format-od'}`}>
                            {m.match_format === 't20' ? 'T20' : `${m.overs_per_innings ?? '?'} ov`}
                          </span>
                          {category === 'all' && (
                            <span className={`team-pill team-pill-${isJunior ? 'junior' : 'senior'}`}>
                              {isJunior ? 'Junior' : 'Senior'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </>
  )
}
