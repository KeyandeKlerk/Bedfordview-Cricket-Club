import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings } from '@/lib/db/club'
import { allStatsRows, bestBowlingInnings, careerBatting, careerBattingTotals, careerBowling, careerBowlingTotals } from '@/lib/db/stats'
import { fmt, overs } from '@/lib/stats/formatters'
import Link from 'next/link'
import { getWords } from '@/lib/wording-server'

// ── Page ──────────────────────────────────────────────────────────────────────

/** The Records view of /stats: all-time bests. */
export default async function RecordsContent({ category, viewSwitch }: { category?: string; viewSwitch: React.ReactNode }) {
  const w = await getWords()
  const cat = category === 'senior' || category === 'junior' ? category : null
  const db = await createServerDb()

  // No category: the totals views (one row per player). With a category: the category-scoped views, filtered here.
  const [batRows, bowlRows, bestBowling, settings] = await Promise.all([
    allStatsRows(async (page) => {
      const rows = cat ? await careerBatting(db, { page }) : await careerBattingTotals(db, { page })
      return rows as Array<(typeof rows)[number] & { team_category?: string | null }>
    }).catch(() => []),
    allStatsRows(async (page) => {
      const rows = cat ? await careerBowling(db, { page }) : await careerBowlingTotals(db, { page })
      return rows as Array<(typeof rows)[number] & { team_category?: string | null }>
    }).catch(() => []),
    bestBowlingInnings(db, { category: cat ?? undefined, limit: 10 }).catch(() => []),
    getClubSettings(db).catch(() => null),
  ])
  const clubName = settings?.name ?? `the ${w.org}`

  const inCat = <T extends { team_category?: string | null }>(r: T) => !cat || r.team_category === cat
  const bats = batRows.filter(inCat)
  const rs = [...bats].sort((a, b) => (b.total_runs ?? 0) - (a.total_runs ?? 0)).slice(0, 10)
  const hs = [...bats].sort((a, b) => (b.highest_score ?? -1) - (a.highest_score ?? -1)).slice(0, 5)
  const wt = [...bowlRows.filter(inCat)].sort((a, b) => (b.wickets ?? 0) - (a.wickets ?? 0)).slice(0, 10)
  const bb = bestBowling

  return (
    <>
      <style>{`
        /* ── PAGE ── */
        .records-page {
          padding-top: var(--nav-h);
          min-height: 100vh;
          padding-bottom: 80px;
        }

        /* ── HERO ── */
        .records-hero {
          padding: 56px 0 48px;
          border-bottom: 1px solid var(--border);
          position: relative;
          overflow: hidden;
          background: linear-gradient(180deg, rgb(var(--c-bg-deep)) 0%, rgb(var(--c-bg)) 100%);
        }
        .records-hero::before {
          content: '';
          position: absolute;
          inset: 0;
          background: radial-gradient(ellipse at 65% 40%, rgba(37,99,235,0.12) 0%, transparent 60%);
          pointer-events: none;
        }
        .records-hero::after {
          content: '';
          position: absolute;
          bottom: -1px; left: 0; right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.4), transparent);
        }
        .records-hero-inner { position: relative; z-index: 1; }
        .records-eyebrow {
          font-family: var(--font-display);
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.25em; text-transform: uppercase;
          color: var(--sky);
          margin-bottom: 12px;
          display: flex; align-items: center; gap: 10px;
        }
        .records-eyebrow::before {
          content: '';
          display: inline-block;
          width: 20px; height: 1px;
          background: var(--sky);
        }
        .records-hero-title {
          font-family: var(--font-display);
          font-size: clamp(40px, 7vw, 72px);
          font-weight: 800;
          color: rgb(var(--c-ink-strong));
          letter-spacing: -0.03em;
          line-height: 1;
          margin-bottom: 14px;
        }
        .records-hero-sub {
          font-family: var(--font-body);
          font-size: 15px;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
          max-width: 480px;
          margin-bottom: 28px;
        }
        .cat-filter { display: flex; gap: 8px; flex-wrap: wrap; }
        .cat-btn {
          padding: 8px 18px; border-radius: 20px;
          border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          background: transparent; color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)));
          font-family: 'Outfit', sans-serif; font-size: 13px; font-weight: 600;
          text-decoration: none;
          transition: all 0.15s; min-height: 38px;
          display: inline-flex; align-items: center; gap: 6px;
        }
        .cat-btn:hover { border-color: rgb(var(--c-blue-mid) / 0.4); color: rgb(var(--c-ink-soft) / calc(0.85 * var(--ink-k))); }
        .cat-btn.active-all { background: rgba(37,99,235,0.18); border-color: rgb(var(--c-blue-mid) / 0.5); color: rgb(var(--c-ink-soft)); }
        .cat-btn.active-senior { background: rgba(37,99,235,0.18); border-color: rgb(var(--c-blue-mid) / 0.5); color: rgb(var(--c-ink-soft)); }
        .cat-btn.active-junior { background: rgb(var(--c-emerald) / 0.15); border-color: rgb(var(--c-emerald) / 0.4); color: rgb(var(--c-emerald-soft)); }
        .cat-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
        .cat-dot-senior { background: rgb(var(--c-blue-mid)); }
        .cat-dot-junior { background: rgb(var(--c-emerald)); }
        .cat-dot-all { background: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k))); }

        /* ── BODY ── */
        .records-body { padding: 52px 0; }

        /* ── GRID ── */
        .records-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 24px;
        }
        @media (max-width: 900px) {
          .records-grid { grid-template-columns: 1fr; }
        }

        /* ── CARD ── */
        .rec-card {
          background: rgb(var(--c-card) / 0.7);
          border: 1px solid rgb(var(--c-blue-mid) / 0.14);
          border-radius: 14px;
          overflow: hidden;
          position: relative;
        }
        .rec-card::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.35), transparent);
          pointer-events: none;
        }

        /* ── CARD HEADER ── */
        .rec-header {
          padding: 16px 22px;
          background: rgb(var(--c-bg-deep) / 0.7);
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }
        .rec-header-left { display: flex; flex-direction: column; gap: 2px; }
        .rec-header-label {
          font-family: var(--font-display);
          font-size: 9px; font-weight: 700;
          letter-spacing: 0.22em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
        }
        .rec-header-title {
          font-family: var(--font-display);
          font-size: 16px; font-weight: 800;
          color: rgb(var(--c-ink));
          letter-spacing: -0.01em;
        }
        .rec-header-icon {
          font-size: 22px;
          opacity: 0.6;
          flex-shrink: 0;
        }

        /* ── LEADERBOARD ROW ── */
        .rec-row {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 13px 22px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.07);
          transition: background 0.15s;
        }
        .rec-row:last-child { border-bottom: none; }
        .rec-row:hover { background: rgba(37,99,235,0.05); }

        /* Gold highlight for top row */
        .rec-row--top {
          background: rgb(var(--c-gold) / 0.05);
          border-bottom: 1px solid rgb(var(--c-gold) / 0.1);
        }
        .rec-row--top:hover { background: rgb(var(--c-gold) / 0.09); }

        .rec-rank {
          font-family: var(--font-display);
          font-size: 12px; font-weight: 700;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          width: 20px;
          text-align: center;
          flex-shrink: 0;
        }
        .rec-row--top .rec-rank { color: rgb(var(--c-gold)); }

        .rec-name {
          font-family: var(--font-display);
          font-size: 14px; font-weight: 700;
          color: rgb(var(--c-ink));
          letter-spacing: -0.01em;
          flex: 1;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .rec-row--top .rec-name { color: rgb(var(--c-ink-strong)); }

        .rec-stats {
          display: flex;
          align-items: center;
          gap: 16px;
          flex-shrink: 0;
        }

        .rec-stat {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 1px;
        }
        .rec-stat-val {
          font-family: var(--font-display);
          font-size: 15px; font-weight: 800;
          color: rgb(var(--c-blue-bright));
          line-height: 1;
        }
        .rec-row--top .rec-stat-val { color: rgb(var(--c-amber)); }
        .rec-stat-lbl {
          font-family: var(--font-body);
          font-size: 9px; font-weight: 600;
          letter-spacing: 0.12em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
        }

        /* Secondary stats (avg, hs) — slightly dimmer */
        .rec-stat--secondary .rec-stat-val {
          font-size: 13px;
          color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k)));
          font-weight: 700;
        }
        .rec-row--top .rec-stat--secondary .rec-stat-val {
          color: rgb(var(--c-amber) / 0.7);
        }

        /* ── FEATURED ROW (Highest Score card) ── */
        .rec-featured {
          padding: 20px 22px 16px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.07);
          background: rgb(var(--c-sky) / 0.04);
          position: relative;
        }
        .rec-featured::before {
          content: '';
          position: absolute;
          left: 0; top: 0; bottom: 0;
          width: 3px;
          background: linear-gradient(180deg, var(--sky), rgb(var(--c-sky) / 0.3));
          border-radius: 0 2px 2px 0;
        }
        .rec-featured-name {
          font-family: var(--font-display);
          font-size: 20px; font-weight: 800;
          color: rgb(var(--c-ink-strong));
          letter-spacing: -0.02em;
          margin-bottom: 4px;
        }
        .rec-featured-score {
          font-family: var(--font-display);
          font-size: 48px; font-weight: 800;
          color: var(--sky);
          line-height: 1;
          letter-spacing: -0.03em;
          margin-bottom: 6px;
        }
        .rec-featured-meta {
          font-family: var(--font-body);
          font-size: 11px;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
          letter-spacing: 0.08em;
          text-transform: uppercase;
          font-weight: 600;
        }

        /* ── COMPACT HS ROW (entries 2-5) ── */
        .rec-hs-row {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 11px 22px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.07);
          transition: background 0.15s;
        }
        .rec-hs-row:last-child { border-bottom: none; }
        .rec-hs-row:hover { background: rgba(37,99,235,0.05); }

        .rec-hs-rank {
          font-family: var(--font-display);
          font-size: 12px; font-weight: 700;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          width: 20px;
          text-align: center;
          flex-shrink: 0;
        }
        .rec-hs-name {
          font-family: var(--font-display);
          font-size: 14px; font-weight: 700;
          color: rgb(var(--c-ink));
          flex: 1; min-width: 0;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .rec-hs-score {
          font-family: var(--font-display);
          font-size: 18px; font-weight: 800;
          color: rgb(var(--c-sky));
          flex-shrink: 0;
        }
        .rec-hs-avg {
          font-family: var(--font-body);
          font-size: 12px;
          color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k)));
          flex-shrink: 0;
          min-width: 52px;
          text-align: right;
        }

        /* ── FIGURES row (Best Bowling) ── */
        .rec-bowl-row {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 11px 22px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.07);
          transition: background 0.15s;
        }
        .rec-bowl-row:last-child { border-bottom: none; }
        .rec-bowl-row:hover { background: rgba(37,99,235,0.05); }
        .rec-bowl-row--top {
          background: rgb(var(--c-gold) / 0.05);
          border-bottom: 1px solid rgb(var(--c-gold) / 0.1);
        }
        .rec-bowl-row--top:hover { background: rgb(var(--c-gold) / 0.09); }

        .rec-bowl-rank {
          font-family: var(--font-display);
          font-size: 12px; font-weight: 700;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          width: 20px; text-align: center; flex-shrink: 0;
        }
        .rec-bowl-row--top .rec-bowl-rank { color: rgb(var(--c-gold)); }

        .rec-bowl-name {
          font-family: var(--font-display);
          font-size: 14px; font-weight: 700;
          color: rgb(var(--c-ink));
          flex: 1; min-width: 0;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .rec-bowl-row--top .rec-bowl-name { color: rgb(var(--c-ink-strong)); }

        .rec-bowl-figures {
          font-family: var(--font-display);
          font-size: 18px; font-weight: 800;
          color: rgb(var(--c-blue-bright));
          flex-shrink: 0;
          letter-spacing: -0.01em;
        }
        .rec-bowl-row--top .rec-bowl-figures { color: rgb(var(--c-amber)); }

        .rec-bowl-detail {
          font-family: var(--font-body);
          font-size: 11px;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
          flex-shrink: 0;
          text-align: right;
          min-width: 52px;
        }

        /* ── EMPTY STATE ── */
        .rec-empty {
          padding: 40px 22px;
          text-align: center;
          font-family: var(--font-body);
          font-size: 13px;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
        }

        /* ── MOBILE ── */
        @media (max-width: 540px) {
          .records-hero { padding: 36px 0 28px; }
          .records-body { padding: 32px 0; }
          .records-grid { gap: 16px; }
          .rec-row { padding: 12px 16px; gap: 10px; }
          .rec-featured { padding: 16px 16px 14px; }
          .rec-hs-row { padding: 10px 16px; gap: 10px; }
          .rec-bowl-row { padding: 10px 16px; gap: 10px; }
          .rec-header { padding: 14px 16px; }
          .rec-stats { gap: 10px; }
          .rec-featured-score { font-size: 40px; }
        }
        @media (max-width: 380px) {
          .rec-stats { gap: 8px; }
          .rec-stat-val { font-size: 13px; }
          .rec-stat--secondary .rec-stat-val { font-size: 12px; }
        }
      `}</style>

      <div className="records-page">

        {/* ── HERO ── */}
        <div className="records-hero">
          <div className="container">
            <div className="records-hero-inner">
              <div className="records-eyebrow">Records</div>
              <h1 className="records-hero-title">{w.Org} Records</h1>
              <p className="records-hero-sub">All-time bests for {clubName}</p>
              <div className="cat-filter">
                <Link href="/stats?view=records" className={`cat-btn${!cat ? ' active-all' : ''}`}>
                  <span className="cat-dot cat-dot-all" />
                  All
                </Link>
                <Link href="/stats?view=records&category=senior" className={`cat-btn${cat === 'senior' ? ' active-senior' : ''}`}>
                  <span className="cat-dot cat-dot-senior" />
                  Senior
                </Link>
                <Link href="/stats?view=records&category=junior" className={`cat-btn${cat === 'junior' ? ' active-junior' : ''}`}>
                  <span className="cat-dot cat-dot-junior" />
                  Junior
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* ── BODY ── */}
        <div className="records-body">
          <div className="container">
            {viewSwitch}
            <div className="records-grid">

              {/* ── 1. Top Run Scorers ── */}
              <div className="rec-card">
                <div className="rec-header">
                  <div className="rec-header-left">
                    <span className="rec-header-label">Batting</span>
                    <span className="rec-header-title">Run Scorers</span>
                  </div>
                  <span className="rec-header-icon">🏏</span>
                </div>

                {rs.length === 0 ? (
                  <div className="rec-empty">No batting records yet.</div>
                ) : (
                  rs.map((p, i) => (
                    <Link
                      key={`${p.player_id}-${i}`}
                      href={`/players/${p.player_id}`}
                      style={{ textDecoration: 'none', display: 'block' }}
                    >
                      <div className={`rec-row${i === 0 ? ' rec-row--top' : ''}`}>
                        <span className="rec-rank">{i + 1}</span>
                        <span className="rec-name">{p.player_name}</span>
                        <div className="rec-stats">
                          <div className="rec-stat">
                            <span className="rec-stat-val">{p.total_runs}</span>
                            <span className="rec-stat-lbl">Runs</span>
                          </div>
                          <div className="rec-stat rec-stat--secondary">
                            <span className="rec-stat-val">{fmt(p.average, 1)}</span>
                            <span className="rec-stat-lbl">Avg</span>
                          </div>
                          <div className="rec-stat rec-stat--secondary">
                            <span className="rec-stat-val">{p.highest_score ?? '—'}</span>
                            <span className="rec-stat-lbl">HS</span>
                          </div>
                        </div>
                      </div>
                    </Link>
                  ))
                )}
              </div>

              {/* ── 2. Highest Individual Scores ── */}
              <div className="rec-card">
                <div className="rec-header">
                  <div className="rec-header-left">
                    <span className="rec-header-label">Batting</span>
                    <span className="rec-header-title">Highest Scores</span>
                  </div>
                  <span className="rec-header-icon">⭐</span>
                </div>

                {hs.length === 0 ? (
                  <div className="rec-empty">No batting records yet.</div>
                ) : (
                  <>
                    {/* Featured top score */}
                    <Link
                      href={`/players/${hs[0].player_id}`}
                      style={{ textDecoration: 'none', display: 'block' }}
                    >
                      <div className="rec-featured">
                        <div className="rec-featured-name">{hs[0].player_name}</div>
                        <div className="rec-featured-score">{hs[0].highest_score ?? '—'}</div>
                        <div className="rec-featured-meta">
                          Career avg {fmt(hs[0].average, 1)} &nbsp;&middot;&nbsp; {hs[0].innings} inns
                        </div>
                      </div>
                    </Link>

                    {/* Remaining entries */}
                    {hs.slice(1).map((p, i) => (
                      <Link
                        key={`${p.player_id}-${i}`}
                        href={`/players/${p.player_id}`}
                        style={{ textDecoration: 'none', display: 'block' }}
                      >
                        <div className="rec-hs-row">
                          <span className="rec-hs-rank">{i + 2}</span>
                          <span className="rec-hs-name">{p.player_name}</span>
                          <span className="rec-hs-score">{p.highest_score ?? '—'}</span>
                          <span className="rec-hs-avg">avg {fmt(p.average, 1)}</span>
                        </div>
                      </Link>
                    ))}
                  </>
                )}
              </div>

              {/* ── 3. Wicket Takers ── */}
              <div className="rec-card">
                <div className="rec-header">
                  <div className="rec-header-left">
                    <span className="rec-header-label">Bowling</span>
                    <span className="rec-header-title">Wicket Takers</span>
                  </div>
                  <span className="rec-header-icon">🎯</span>
                </div>

                {wt.length === 0 ? (
                  <div className="rec-empty">No bowling records yet.</div>
                ) : (
                  wt.map((p, i) => (
                    <Link
                      key={`${p.player_id}-${i}`}
                      href={`/players/${p.player_id}`}
                      style={{ textDecoration: 'none', display: 'block' }}
                    >
                      <div className={`rec-row${i === 0 ? ' rec-row--top' : ''}`}>
                        <span className="rec-rank">{i + 1}</span>
                        <span className="rec-name">{p.player_name}</span>
                        <div className="rec-stats">
                          <div className="rec-stat">
                            <span className="rec-stat-val">{p.wickets}</span>
                            <span className="rec-stat-lbl">Wkts</span>
                          </div>
                          <div className="rec-stat rec-stat--secondary">
                            <span className="rec-stat-val">{fmt(p.average, 1)}</span>
                            <span className="rec-stat-lbl">Avg</span>
                          </div>
                          <div className="rec-stat rec-stat--secondary">
                            <span className="rec-stat-val">{fmt(p.economy, 1)}</span>
                            <span className="rec-stat-lbl">Econ</span>
                          </div>
                        </div>
                      </div>
                    </Link>
                  ))
                )}
              </div>

              {/* ── 4. Best Bowling Figures ── */}
              <div className="rec-card">
                <div className="rec-header">
                  <div className="rec-header-left">
                    <span className="rec-header-label">Bowling</span>
                    <span className="rec-header-title">Best Figures</span>
                  </div>
                  <span className="rec-header-icon">🔥</span>
                </div>

                {bb.length === 0 ? (
                  <div className="rec-empty">No bowling records yet.</div>
                ) : (
                  bb.map((p, i) => (
                    <Link
                      key={`${p.innings_id}-${i}`}
                      href={`/players/${p.player_id}`}
                      style={{ textDecoration: 'none', display: 'block' }}
                    >
                      <div className={`rec-bowl-row${i === 0 ? ' rec-bowl-row--top' : ''}`}>
                        <span className="rec-bowl-rank">{i + 1}</span>
                        <span className="rec-bowl-name">{p.player_name}</span>
                        <span className="rec-bowl-figures">
                          {p.wickets}/{p.runs_conceded}
                        </span>
                        <span className="rec-bowl-detail">
                          {overs(p.legal_balls)} ov
                        </span>
                      </div>
                    </Link>
                  ))
                )}
              </div>

            </div>
          </div>
        </div>

      </div>
    </>
  )
}
