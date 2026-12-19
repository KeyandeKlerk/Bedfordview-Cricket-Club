'use client'
import { matchLabel } from '@/lib/cricket/match-label'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createBrowserDb } from '@/lib/supabase/browser'
import { listLiveMatches, type LiveMatch as LiveMatchData } from '@/lib/db/cricket'
import { useClub, useWords } from '@/components/layout/SessionProvider'

interface LiveMatch {
  id: string
  match_date: string
  venue: string | null
  opponent: { canonical_name: string } | null
  competition: { name: string; overs_per_innings: number | null; match_format: string }
  status: string
  score: { runs: number; wickets: number; overs: string; rr: string } | null
  chasing: { target: number; need: number; balls: number; isDls: boolean } | null
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' })
}

function oversText(legalBalls: number) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`
}

function toView({ match: m, innings, inningsRows }: LiveMatchData): LiveMatch {
  // Live = match status (in_progress or innings_break). Show the innings in progress, else the latest.
  const active = innings.find((i) => i.status === 'in_progress') ?? innings[innings.length - 1]
  let score: LiveMatch['score'] = null
  let chasing: LiveMatch['chasing'] = null
  if (active) {
    const balls = active.legal_balls ?? 0
    const runs = active.total_runs ?? 0
    score = {
      runs,
      wickets: active.wickets ?? 0,
      overs: oversText(balls),
      rr: balls > 0 ? ((runs / balls) * 6).toFixed(2) : '0.00',
    }
  }
  const row = active ? inningsRows.find((r) => r.id === active.innings_id) : undefined
  if (active && row?.target) {
    const total = (m.overs_per_innings ?? 20) * 6
    chasing = {
      target: row.target,
      need: row.target - (active.total_runs ?? 0),
      balls: total - (active.legal_balls ?? 0),
      isDls: row.is_dls ?? false,
    }
  }
  return {
    id: m.id,
    match_date: m.match_date,
    venue: m.ground?.name ?? null,
    opponent: m.opponent ? { canonical_name: m.opponent.canonical_name } : null,
    competition: { name: matchLabel(m), overs_per_innings: m.overs_per_innings, match_format: m.match_format },
    status: m.status,
    score,
    chasing,
  }
}

export default function LivePage() {
  const w = useWords()
  const club = useClub()
  const [matches, setMatches] = useState<LiveMatch[]>([])
  const [loading, setLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const fetchLive = useCallback(async () => {
    try {
      const live = await listLiveMatches(createBrowserDb())
      setMatches(live.map(toView))
    } catch {
      // keep the previous list on a transient error
    }
    setLoading(false)
    setLastUpdated(new Date())
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
    void fetchLive()
    // Poll only while the tab is visible; coming back refetches at once.
    const interval = setInterval(() => { if (document.visibilityState === 'visible') void fetchLive() }, 30_000)
    const onVisible = () => { if (document.visibilityState === 'visible') void fetchLive() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [fetchLive])

  return (
    <>
      <style>{`
        .live-page {
          padding-top: var(--nav-h);
          min-height: 100vh;
          padding-bottom: 80px;
          overflow-x: hidden;
        }

        /* ── HERO ── */
        .live-hero {
          position: relative;
          overflow: hidden;
          padding: 52px 0 48px;
          background: linear-gradient(180deg, rgb(var(--c-bg-deep)) 0%, rgb(var(--c-bg)) 100%);
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.15);
        }
        .live-hero::before {
          content: '';
          position: absolute;
          top: -100px; right: -100px;
          width: 500px; height: 500px;
          background: radial-gradient(circle, rgb(var(--c-red) / 0.08) 0%, transparent 60%);
          pointer-events: none;
        }
        .live-hero::after {
          content: '';
          position: absolute;
          bottom: -1px; left: 0; right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.35), transparent);
        }

        .live-hero-inner {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 20px;
          flex-wrap: wrap;
          position: relative; z-index: 1;
        }

        .live-eyebrow {
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.25em; text-transform: uppercase;
          color: rgb(var(--c-sky));
          margin-bottom: 10px;
          display: flex; align-items: center; gap: 10px;
        }
        .live-eyebrow-line {
          display: inline-block;
          width: 20px; height: 1px;
          background: linear-gradient(90deg, rgb(var(--c-sky)), transparent);
        }

        .live-hero-title {
          font-family: 'Syne', sans-serif;
          font-size: clamp(36px, 6vw, 60px);
          font-weight: 800;
          color: rgb(var(--c-ink-strong));
          letter-spacing: -0.03em;
          line-height: 1;
          display: flex;
          align-items: center;
          gap: 20px;
          flex-wrap: wrap;
        }
        .live-badge {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 6px 16px;
          background: rgb(var(--c-red) / 0.12);
          border: 1px solid rgb(var(--c-red) / 0.3);
          border-radius: 8px;
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 700;
          letter-spacing: 0.18em; text-transform: uppercase;
          color: rgb(var(--c-red-soft));
          vertical-align: middle;
        }
        .live-badge-dot {
          width: 6px; height: 6px; border-radius: 50%;
          background: rgb(var(--c-red));
          box-shadow: 0 0 8px rgb(var(--c-red) / 0.8);
          animation: blink 1.2s ease-in-out infinite;
        }
        @keyframes blink { 0%,100%{ opacity:1; } 50%{ opacity:0.25; } }

        .live-hero-sub {
          font-family: 'Outfit', sans-serif;
          font-size: 14px;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
          margin-top: 12px;
        }

        .live-updated {
          font-family: 'Outfit', sans-serif;
          font-size: 11px;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          text-align: right;
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 4px;
        }
        .live-updated-label {
          letter-spacing: 0.12em;
          text-transform: uppercase;
          font-weight: 600;
          font-size: 9px;
          color: rgb(var(--c-ink-soft) / calc(0.25 * var(--ink-k)));
        }

        /* ── BODY ── */
        .live-body { padding: 44px 0; }

        /* ── MATCH CARD ── */
        .live-match-card {
          background: rgb(var(--c-card) / 0.8);
          border: 1px solid rgb(var(--c-blue-mid) / 0.16);
          border-radius: 16px;
          overflow: hidden;
          margin-bottom: 24px;
          position: relative;
          backdrop-filter: blur(12px);
        }
        .live-match-card::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 3px;
          background: linear-gradient(90deg, rgb(var(--c-red)), rgb(var(--c-orange)), rgb(var(--c-red)));
          background-size: 200% 100%;
          animation: shimmer 3s linear infinite;
        }
        @keyframes shimmer { 0%{ background-position: 200% 0; } 100%{ background-position: -200% 0; } }

        /* Card top: teams + score */
        .lmc-top {
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 24px;
          align-items: center;
          padding: 28px 28px 20px;
        }
        @media (max-width: 600px) {
          .lmc-top { grid-template-columns: 1fr; padding: 20px 20px 16px; }
          .lmc-score-panel { text-align: left; }
          .lmc-score-detail { justify-content: flex-start; }
          .lmc-footer { padding: 14px 20px; }
          .live-hero { padding: 36px 0 32px; }
        }
        @media (max-width: 480px) {
          .lmc-top { padding: 16px 16px 14px; }
          .lmc-footer { padding: 12px 16px; }
          .lmc-chase { margin: 0 16px 16px; padding: 10px 14px; font-size: 12px; }
          .lmc-watch-btn { padding: 10px 18px; font-size: 12px; }
          .live-body { padding: 28px 0; }
        }

        .lmc-status {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          margin-bottom: 12px;
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.2em; text-transform: uppercase;
          color: rgb(var(--c-red-soft));
        }
        .lmc-status-dot {
          width: 5px; height: 5px; border-radius: 50%;
          background: rgb(var(--c-red));
          box-shadow: 0 0 6px rgb(var(--c-red) / 0.8);
          animation: blink 1.2s ease-in-out infinite;
        }

        .lmc-teams {
          font-family: 'Syne', sans-serif;
          font-size: clamp(22px, 3.5vw, 32px);
          font-weight: 800;
          color: rgb(var(--c-ink-strong));
          letter-spacing: -0.02em;
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
          margin-bottom: 10px;
        }
        .lmc-vs {
          font-family: 'Outfit', sans-serif;
          font-size: 12px; font-weight: 600;
          color: rgb(var(--c-sky));
          padding: 3px 10px; border-radius: 5px;
          background: rgb(var(--c-sky) / 0.1);
          border: 1px solid rgb(var(--c-sky) / 0.2);
        }

        .lmc-meta {
          display: flex;
          gap: 16px;
          flex-wrap: wrap;
          font-family: 'Outfit', sans-serif;
          font-size: 12px;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
        }
        .lmc-meta-item {
          display: flex;
          align-items: center;
          gap: 6px;
        }

        /* Score panel */
        .lmc-score-panel {
          text-align: right;
          flex-shrink: 0;
        }
        .lmc-score {
          font-family: 'Syne', sans-serif;
          font-size: clamp(44px, 7vw, 68px);
          font-weight: 800;
          color: rgb(var(--c-blue-bright));
          line-height: 1;
          letter-spacing: -0.03em;
        }
        .lmc-score-wkts {
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          font-size: 0.6em;
        }
        .lmc-score-detail {
          font-family: 'Outfit', sans-serif;
          font-size: 12px;
          color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k)));
          margin-top: 6px;
          display: flex;
          gap: 10px;
          justify-content: flex-end;
          align-items: center;
          flex-wrap: wrap;
        }
        .lmc-rr-pill {
          padding: 2px 8px; border-radius: 5px;
          background: rgba(37,99,235,0.12);
          border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          font-size: 11px; font-weight: 600;
          color: rgb(var(--c-ink-soft));
        }

        /* Chasing banner */
        .lmc-chase {
          margin: 0 20px 20px;
          padding: 12px 18px;
          background: rgb(var(--c-gold) / 0.08);
          border: 1px solid rgb(var(--c-gold) / 0.2);
          border-radius: 8px;
          font-family: 'Outfit', sans-serif;
          font-size: 13px; font-weight: 600;
          color: rgb(var(--c-amber));
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .lmc-chase-icon { font-size: 14px; }

        /* Card footer actions */
        .lmc-footer {
          border-top: 1px solid rgb(var(--c-blue-mid) / 0.1);
          padding: 16px 28px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          background: rgb(var(--c-surface) / 0.4);
          flex-wrap: wrap;
        }
        .lmc-footer-comp {
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 600;
          letter-spacing: 0.1em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
        }
        .lmc-watch-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 10px 24px;
          border-radius: 8px;
          background: linear-gradient(135deg, #2563eb, #0ea5e9);
          color: #fff;
          font-family: 'Outfit', sans-serif;
          font-size: 13px; font-weight: 700;
          text-decoration: none;
          transition: opacity 0.15s, transform 0.15s;
          box-shadow: 0 4px 16px rgba(37,99,235,0.3);
          white-space: nowrap;
        }
        .lmc-watch-btn:hover { opacity: 0.9; transform: translateY(-1px); }

        /* ── EMPTY STATE ── */
        .live-empty {
          text-align: center;
          padding: 80px 20px;
          position: relative;
        }
        .live-empty-ring {
          width: 120px; height: 120px;
          border-radius: 50%;
          border: 1px solid rgb(var(--c-blue-mid) / 0.12);
          display: flex; align-items: center; justify-content: center;
          margin: 0 auto 28px;
          position: relative;
        }
        .live-empty-ring::before {
          content: '';
          position: absolute;
          inset: 12px;
          border-radius: 50%;
          border: 1px solid rgb(var(--c-blue-mid) / 0.07);
        }
        .live-empty-icon {
          font-size: 36px;
          opacity: 0.4;
        }
        .live-empty-title {
          font-family: 'Syne', sans-serif;
          font-size: 22px; font-weight: 800;
          color: rgb(var(--c-ink-soft) / calc(0.25 * var(--ink-k)));
          letter-spacing: -0.01em;
          margin-bottom: 10px;
        }
        .live-empty-sub {
          font-family: 'Outfit', sans-serif;
          font-size: 14px;
          color: rgb(var(--c-ink-soft) / calc(0.25 * var(--ink-k)));
          line-height: 1.6;
          margin-bottom: 28px;
        }

        /* ── LOADING ── */
        .live-loading {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 100px 20px;
          gap: 20px;
        }
        .live-spinner {
          width: 36px; height: 36px;
          border-radius: 50%;
          border: 2px solid rgb(var(--c-blue-mid) / 0.15);
          border-top-color: rgb(var(--c-blue-mid));
          animation: spin 0.8s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        .live-loading-text {
          font-family: 'Outfit', sans-serif;
          font-size: 13px;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
          letter-spacing: 0.05em;
        }
      `}</style>

      <div className="live-page">
        {/* ── HERO ── */}
        <div className="live-hero">
          <div className="container">
            <div className="live-hero-inner">
              <div>
                <div className="live-eyebrow">
                  <span className="live-eyebrow-line" />
                  {club.name}
                </div>
                <div className="live-hero-title">
                  Live Scores
                  {!loading && matches.length > 0 && (
                    <span className="live-badge">
                      <span className="live-badge-dot" />
                      {matches.length} live
                    </span>
                  )}
                </div>
                <div className="live-hero-sub">
                  Real-time scoring updated every 30 seconds.
                </div>
              </div>
              {lastUpdated && (
                <div className="live-updated">
                  <span className="live-updated-label">Last updated</span>
                  <span>{lastUpdated.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── BODY ── */}
        <div className="live-body">
          <div className="container">
            {loading ? (
              <div className="live-loading">
                <div className="live-spinner" />
                <div className="live-loading-text">Checking for live matches…</div>
              </div>
            ) : matches.length === 0 ? (
              <div className="live-empty">
                <div className="live-empty-ring">
                  <span className="live-empty-icon">🏏</span>
                </div>
                <div className="live-empty-title">No matches live right now</div>
                <div className="live-empty-sub">
                  Check back on match day, or browse upcoming fixtures<br />to see what&apos;s coming up.
                </div>
                <Link href="/fixtures" className="btn btn-ghost">
                  View Fixtures
                </Link>
              </div>
            ) : (
              matches.map(m => (
                <div key={m.id} className="live-match-card">
                  <div className="lmc-top">
                    <div>
                      <div className="lmc-status">
                        <span className="lmc-status-dot" />
                        {m.status === 'innings_break' ? 'Innings break' : 'In progress'}
                      </div>
                      <div className="lmc-teams">
                        {club.shortName}
                        <span className="lmc-vs">vs</span>
                        {m.opponent?.canonical_name ?? 'Opposition'}
                      </div>
                      <div className="lmc-meta">
                        <span className="lmc-meta-item">📅 {formatDate(m.match_date)}</span>
                        {m.venue && <span className="lmc-meta-item">📍 {m.venue}</span>}
                        {m.competition && (
                          <span className="lmc-meta-item">
                            {m.competition.overs_per_innings} overs
                            {!(w.type === 'school' && m.competition.match_format === 'club') && ` · ${m.competition.match_format?.toUpperCase()}`}
                          </span>
                        )}
                      </div>
                    </div>

                    {m.score ? (
                      <div className="lmc-score-panel">
                        <div className="lmc-score">
                          {m.score.runs}
                          <span className="lmc-score-wkts">/{m.score.wickets}</span>
                        </div>
                        <div className="lmc-score-detail">
                          {m.score.overs} overs
                          <span className="lmc-rr-pill">RR {m.score.rr}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="lmc-score-panel" style={{ color: 'rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)))', fontFamily: 'Outfit, sans-serif', fontSize: 13 }}>
                        Starting soon…
                      </div>
                    )}
                  </div>

                  {m.chasing && m.chasing.need > 0 && (
                    <div className="lmc-chase">
                      <span className="lmc-chase-icon">🎯</span>
                      Need <strong style={{ color: 'rgb(var(--c-amber-pale))', margin: '0 4px' }}>{m.chasing.need}</strong> runs off{' '}
                      <strong style={{ color: 'rgb(var(--c-amber-pale))', margin: '0 4px' }}>{m.chasing.balls}</strong> balls
                      (target {m.chasing.target}{m.chasing.isDls && <span style={{ marginLeft: 5, fontSize: 10, fontWeight: 700, color: 'rgb(var(--c-sky-soft))', background: 'rgb(var(--c-sky) / 0.15)', border: '1px solid rgb(var(--c-sky) / 0.35)', borderRadius: 3, padding: '0 4px', verticalAlign: 'middle' }}>DLS</span>})
                    </div>
                  )}

                  <div className="lmc-footer">
                    <span className="lmc-footer-comp">
                      {m.competition.name}
                    </span>
                    <Link href={`/matches/${m.id}`} className="lmc-watch-btn">
                      Watch Live →
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </>
  )
}
