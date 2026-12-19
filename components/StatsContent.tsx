'use client'
import { createBrowserDb } from '@/lib/supabase/browser'
import { PAGE_SIZE } from '@/lib/db/paging'
import TeamFilter, { teamOptions } from '@/components/TeamFilter'
import { listSeasons, listCompetitions, listPublicTeams, type PublicTeam } from '@/lib/db/club'
import {
  careerBatting, careerBowling, careerFielding, seasonBatting, seasonBowling, seasonFielding,
  competitionBatting, competitionBowling, competitionFielding, teamBatting, teamBowling, teamFielding,
} from '@/lib/db/stats'
import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { overs, fmt, bestFigures, BATTING_COLS, BOWLING_COLS, FIELDING_COLS } from '@/lib/stats/formatters'

interface Season      { id: string; name: string; is_active: boolean }
interface Competition { id: string; name: string; season_id: string; type: string; category: string }

type Tab     = 'batting' | 'bowling' | 'fielding'
type SortDir = 'asc' | 'desc'

const TAB_DEFAULTS: Record<Tab, string> = {
  batting:  'total_runs',
  bowling:  'wickets',
  fielding: 'total_dismissals',
}

type TeamCategory = 'senior' | 'junior'

export default function StatsContent({ initialCategory = 'senior', initialTeam = '', juniorLists = true, viewSwitch = null }: { initialCategory?: TeamCategory; initialTeam?: string; juniorLists?: boolean; viewSwitch?: React.ReactNode }) {
  const [category, setCategory]         = useState<TeamCategory>(initialCategory)
  const [seasons, setSeasons]           = useState<Season[]>([])
  const [competitions, setCompetitions] = useState<Competition[]>([])
  const [selectedSeasonId, setSelectedSeasonId] = useState<string | 'career'>('career')
  const [selectedCompId, setSelectedCompId]     = useState<string | null>(null)

  const [teams, setTeams] = useState<PublicTeam[]>([])
  const [teamId, setTeamId] = useState(initialTeam)
  // Retired teams keep their statistics. With children protected, junior teams and leagues are not offered: their players are of one age group.
  const listsOff = category === 'junior' && !juniorLists
  const options = useMemo(() => listsOff ? [] : teamOptions(teams, category, new Set(teams.map(t => t.id))), [teams, category, listsOff])
  const chosen = options.find(t => t.id === teamId)?.id ?? ''

  const [tab, setTab]           = useState<Tab>('batting')
  const [batting, setBatting]   = useState<any[]>([])
  const [bowling, setBowling]   = useState<any[]>([])
  const [fielding, setFielding] = useState<any[]>([])
  const [loading, setLoading]   = useState(true)

  const [search, setSearch]       = useState('')
  const [sortKey, setSortKey]     = useState<string>('total_runs')
  const [sortDir, setSortDir]     = useState<SortDir>('desc')
  const [showAllCols, setShowAllCols] = useState(false)

  // Load seasons + competitions once
  useEffect(() => {
    async function init() {
      try {
        const db = createBrowserDb()
        const [sList, cList, tList] = await Promise.all([listSeasons(db), listCompetitions(db), listPublicTeams(db).catch(() => [])])
        setTeams(tList)
        const linked = tList.find(t => t.id === initialTeam)
        if (linked) setCategory(linked.category === 'junior' ? 'junior' : 'senior')
        setSeasons(sList)
        setCompetitions(cList)
        const active = sList.find((s: Season) => s.is_active)
        setSelectedSeasonId(active ? active.id : 'career')
      } catch {
        setSeasons([])
        setCompetitions([])
      }
    }
    init()
  }, [initialTeam])

  // Reset competition when season or category changes
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the dependent filter
  useEffect(() => { setSelectedCompId(null) }, [selectedSeasonId, category])

  // Reset sort and column mode when tab changes
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset sort when the tab changes
    setSortKey(TAB_DEFAULTS[tab])
    setSortDir('desc')
    setShowAllCols(false)
  }, [tab])

  // Fetch stats whenever the active filter or category changes
  useEffect(() => {
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset before the async reload
    setLoading(true)
    // The views are per (player, team_category); the category filter is applied here, so read every page.
    async function all<T extends { team_category: string | null }>(fetchPage: (page: number) => Promise<T[]>): Promise<T[]> {
      const out: T[] = []
      for (let page = 0; page < 50; page++) {
        const rows = await fetchPage(page)
        out.push(...rows)
        if (rows.length < PAGE_SIZE) break
      }
      return out.filter(r => r.team_category === category)
    }
    async function load() {
      try {
        const db = createBrowserDb()
        let b: unknown[], w: unknown[], f: unknown[]
        if (chosen) {
          const o = (page: number) => ({ teamId: chosen, seasonId: selectedSeasonId === 'career' ? null : selectedSeasonId, page })
          ;[b, w, f] = await Promise.all([
            all(p => teamBatting(db, o(p))), all(p => teamBowling(db, o(p))), all(p => teamFielding(db, o(p))),
          ])
        } else if (selectedCompId) {
          const o = (page: number) => ({ competitionId: selectedCompId, page })
          ;[b, w, f] = await Promise.all([
            all(p => competitionBatting(db, o(p))), all(p => competitionBowling(db, o(p))), all(p => competitionFielding(db, o(p))),
          ])
        } else if (selectedSeasonId === 'career') {
          ;[b, w, f] = await Promise.all([
            all(p => careerBatting(db, { page: p })), all(p => careerBowling(db, { page: p })), all(p => careerFielding(db, { page: p })),
          ])
        } else {
          const o = (page: number) => ({ seasonId: selectedSeasonId, page })
          ;[b, w, f] = await Promise.all([
            all(p => seasonBatting(db, o(p))), all(p => seasonBowling(db, o(p))), all(p => seasonFielding(db, o(p))),
          ])
        }
        if (cancelled) return
        setBatting(b)
        setBowling(w)
        setFielding(f)
      } catch {
        if (!cancelled) { setBatting([]); setBowling([]); setFielding([]) }
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [selectedSeasonId, selectedCompId, category, chosen])

  const visibleComps = useMemo(() => {
    if (selectedSeasonId === 'career' || listsOff) return []
    return competitions.filter(c => c.season_id === selectedSeasonId && c.category === category)
  }, [competitions, selectedSeasonId, category, listsOff])

  const rows = useMemo(() => {
    const rawMap: Record<Tab, any[]> = { batting, bowling, fielding }
    const raw = rawMap[tab]

    const augmented = tab === 'bowling'
      ? raw.map(r => {
          const ovsFloat = r.legal_balls > 0 ? r.legal_balls / 6 : null
          return {
            ...r,
            bowling_avg:  r.wickets > 0 && r.runs_conceded != null
              ? +(r.runs_conceded / r.wickets).toFixed(2)
              : null,
            best_bowling: Number(r.best_bowling_wickets) > 0
              ? r.best_bowling_wickets * 10000 - (r.best_bowling_runs ?? 9999)
              : -1,
            wd_po:   ovsFloat ? +(r.wides   / ovsFloat).toFixed(2) : null,
            nb_po:   ovsFloat ? +(r.no_balls / ovsFloat).toFixed(2) : null,
            bdry_po: ovsFloat && r.boundaries != null ? +(r.boundaries / ovsFloat).toFixed(2) : null,
          }
        })
      : tab === 'batting'
        ? raw.map(r => {
            const bdries = (Number(r.fours) || 0) + (Number(r.sixes) || 0)
            return {
              ...r,
              balls_per_boundary: bdries > 0 && r.balls_faced > 0
                ? +(r.balls_faced / bdries).toFixed(1)
                : null,
            }
          })
        : raw

    const q = search.trim().toLowerCase()
    const filtered = q
      ? augmented.filter((r: any) => r.player_name?.toLowerCase().includes(q))
      : augmented

    return [...filtered].sort((a: any, b: any) => {
      const av = a[sortKey] ?? (sortDir === 'desc' ? -Infinity : Infinity)
      const bv = b[sortKey] ?? (sortDir === 'desc' ? -Infinity : Infinity)
      return sortDir === 'desc' ? bv - av : av - bv
    })
  }, [tab, batting, bowling, fielding, search, sortKey, sortDir])

  function toggleSort(key: string) {
    if (sortKey === key) setSortDir(d => d === 'desc' ? 'asc' : 'desc')
    else { setSortKey(key); setSortDir('desc') }
  }

  const BATTING_CORE_KEYS = new Set(['matches', 'innings', 'total_runs', 'highest_score', 'average', 'strike_rate', 'fifties'])
  const BOWLING_CORE_KEYS = new Set(['matches', 'legal_balls', 'wickets', 'runs_conceded', 'best_bowling', 'bowling_avg', 'economy'])

  const allCols = tab === 'batting' ? BATTING_COLS : tab === 'bowling' ? BOWLING_COLS : FIELDING_COLS
  const cols = (tab === 'batting' && !showAllCols)
    ? BATTING_COLS.filter(c => BATTING_CORE_KEYS.has(c.key))
    : (tab === 'bowling' && !showAllCols)
      ? BOWLING_COLS.filter(c => BOWLING_CORE_KEYS.has(c.key))
      : allCols

  return (
    <>
      <style>{`
        .stats-page { padding-top: var(--nav-h); min-height: 100vh; }

        /* ── CATEGORY FILTER ── */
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
        .cat-btn.active-senior { background: rgba(37,99,235,0.18); border-color: rgb(var(--c-blue-mid) / 0.5); color: rgb(var(--c-ink-soft)); }
        .cat-btn.active-junior { background: rgb(var(--c-emerald) / 0.15); border-color: rgb(var(--c-emerald) / 0.4); color: rgb(var(--c-emerald-soft)); }
        .cat-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
        .cat-dot-senior { background: rgb(var(--c-blue-mid)); }
        .cat-dot-junior { background: rgb(var(--c-emerald)); }

        /* ── TABS ── */
        .stats-tabs-scroll {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
          margin-bottom: 28px;
        }
        .stats-tabs {
          display: flex;
          gap: 0;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.12);
          min-width: max-content;
        }
        .stats-tab {
          padding: 14px 28px;
          font-family: 'Syne', sans-serif;
          font-size: 15px; font-weight: 800;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
          border: none; background: none; cursor: pointer;
          border-bottom: 2px solid transparent;
          margin-bottom: -1px;
          transition: color 0.15s, border-color 0.15s;
          display: flex; align-items: center; gap: 8px;
          letter-spacing: -0.01em;
          touch-action: manipulation;
        }
        .stats-tab:hover { color: rgb(var(--c-ink-soft) / calc(0.75 * var(--ink-k))); }
        .stats-tab.active { color: rgb(var(--c-blue-bright)); border-bottom-color: rgb(var(--c-blue-mid)); }
        .stats-tab-icon {
          width: 26px; height: 26px; border-radius: 7px;
          background: rgba(37,99,235,0.12);
          border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          display: flex; align-items: center; justify-content: center;
          font-size: 13px;
        }
        .stats-tab.active .stats-tab-icon {
          background: rgba(37,99,235,0.25);
          border-color: rgb(var(--c-blue-mid) / 0.4);
        }

        /* ── FILTERS ── */
        .stats-filters { display: flex; flex-direction: column; gap: 14px; margin-bottom: 24px; }
        .stats-filter-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .filter-label {
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
          flex-shrink: 0; width: 80px;
        }
        .season-tab, .comp-tab {
          padding: 6px 14px; border-radius: 20px;
          border: 1px solid rgb(var(--c-blue-mid) / 0.18);
          background: transparent; color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
          font-family: 'Outfit', sans-serif; font-size: 12px; font-weight: 600;
          cursor: pointer; transition: all 0.15s; min-height: 32px;
          touch-action: manipulation; white-space: nowrap;
        }
        .season-tab:hover, .comp-tab:hover {
          border-color: rgb(var(--c-blue-mid) / 0.4); color: rgb(var(--c-ink-soft) / calc(0.8 * var(--ink-k)));
        }
        .season-tab.active {
          background: rgba(37,99,235,0.18); border-color: rgb(var(--c-blue-mid) / 0.5); color: rgb(var(--c-ink-soft));
        }
        .comp-tab.active {
          background: rgba(14,165,233,0.12); border-color: rgba(14,165,233,0.4); color: rgb(var(--c-sky));
        }

        /* ── SEARCH ── */
        .stats-search-wrap { position: relative; max-width: 320px; width: 100%; }
        .stats-search-icon {
          position: absolute; left: 12px; top: 50%;
          transform: translateY(-50%);
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); font-size: 14px; pointer-events: none;
        }
        .stats-search {
          width: 100%; padding: 9px 14px 9px 36px;
          background: rgb(var(--c-card) / 0.7); border: 1px solid rgb(var(--c-blue-mid) / 0.18);
          border-radius: 8px; color: rgb(var(--c-ink));
          font-family: 'Outfit', sans-serif; font-size: 13px;
          outline: none; transition: border-color 0.15s; box-sizing: border-box;
        }
        .stats-search::placeholder { color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k))); }
        .stats-search:focus { border-color: rgb(var(--c-blue-mid) / 0.45); }

        /* ── SUMMARY CARDS ── */
        .stats-summary {
          display: grid; grid-template-columns: repeat(4, 1fr);
          gap: 12px; margin-bottom: 24px;
        }
        .summary-card {
          background: rgb(var(--c-card) / 0.6); border: 1px solid rgb(var(--c-blue-mid) / 0.1);
          border-radius: 10px; padding: 16px; text-align: center;
        }
        .summary-val {
          font-family: 'Syne', sans-serif; font-size: 28px; font-weight: 800;
          color: rgb(var(--c-ink-soft)); line-height: 1; margin-bottom: 5px;
        }
        .summary-lbl {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.18em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
        }

        /* ── TABLE ── */
        .stats-panel {
          background: rgb(var(--c-card) / 0.7); border: 1px solid rgb(var(--c-blue-mid) / 0.12);
          border-radius: 14px; overflow: hidden; position: relative; margin-bottom: 60px;
        }
        .stats-panel::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.4), transparent);
        }
        .stats-panel-header {
          padding: 16px 22px; border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
          display: flex; align-items: center; justify-content: space-between;
        }
        .stats-panel-title {
          font-family: 'Syne', sans-serif; font-size: 15px; font-weight: 800;
          color: rgb(var(--c-ink)); letter-spacing: -0.01em;
          display: flex; align-items: center; gap: 8px;
        }
        .stats-panel-count {
          font-family: 'Outfit', sans-serif; font-size: 11px; color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
        }

        .table-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
        .stats-table { width: 100%; border-collapse: collapse; font-size: 13px; }
        .stats-table th {
          font-family: 'Outfit', sans-serif;
          font-size: 9px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k))); text-align: right;
          padding: 10px 14px; border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
          white-space: nowrap; cursor: pointer; user-select: none; transition: color 0.15s;
        }
        .stats-table th:hover { color: rgb(var(--c-ink-soft) / calc(0.7 * var(--ink-k))); }
        .stats-table th.sorted { color: rgb(var(--c-blue-bright)); }
        .stats-table th:first-child { text-align: center; cursor: default; }
        .stats-table th.player-col { text-align: left; cursor: default; }
        .sort-arrow { margin-left: 3px; opacity: 0.7; }

        .stats-table td {
          padding: 11px 14px; border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.06);
          font-family: 'Outfit', sans-serif; color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k)));
          text-align: right; vertical-align: middle; white-space: nowrap;
        }
        .stats-table td:first-child { text-align: center; }
        .stats-table td.player-col { text-align: left; }
        .stats-table tbody tr:last-child td { border-bottom: none; }
        .stats-table tbody tr:hover { background: rgba(37,99,235,0.04); }

        .rank-cell {
          font-family: 'Syne', sans-serif; font-size: 12px; font-weight: 800; width: 32px;
        }
        .rank-1 { color: rgb(var(--c-amber)); }
        .rank-2 { color: rgb(var(--c-ink-slate-2) / 0.7); }
        .rank-3 { color: rgb(var(--c-bronze)); }
        .rank-n { color: rgb(var(--c-ink-soft) / calc(0.2 * var(--ink-k))); }

        .player-name-cell {
          font-family: 'Syne', sans-serif; font-weight: 700; font-size: 13px;
          color: rgb(var(--c-ink)); letter-spacing: -0.01em; min-width: 130px;
        }
        .key-stat {
          font-family: 'Syne', sans-serif; font-size: 15px; font-weight: 800; color: rgb(var(--c-blue-bright));
        }
        .best-figures {
          font-family: 'Syne', sans-serif; font-size: 13px; font-weight: 700; color: rgb(var(--c-ink-soft));
        }

        .player-link {
          color: rgb(var(--c-ink)); text-decoration: none; transition: color 0.15s;
        }
        .player-link:hover {
          color: rgb(var(--c-blue-bright)); text-decoration: underline;
          text-decoration-color: rgb(var(--c-blue-bright) / 0.4); text-underline-offset: 3px;
        }

        .empty-stats {
          padding: 56px 20px; text-align: center;
          font-family: 'Outfit', sans-serif; font-size: 14px; line-height: 1.7;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
        }

        /* ── FIELDING NOTE ── */
        .fielding-note {
          font-family: 'Outfit', sans-serif; font-size: 12px;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k))); line-height: 1.6;
          padding: 12px 16px; border-radius: 8px;
          background: rgba(37,99,235,0.05); border: 1px solid rgb(var(--c-blue-mid) / 0.1);
          margin-bottom: 20px;
        }

        @media (max-width: 768px) {
          .stats-tabs-scroll { margin-bottom: 20px; }
          .stats-tab { padding: 12px 16px; font-size: 14px; }
          .filter-label { display: none; }
          .stats-summary { grid-template-columns: repeat(2, 1fr); }
          .stats-table { font-size: 12px; }
          .stats-table th { padding: 8px 10px; font-size: 8px; }
          .stats-table td { padding: 9px 10px; }
          .key-stat { font-size: 14px; }
          .player-name-cell { font-size: 12px; min-width: 100px; }
          .summary-val { font-size: 22px; }
        }
        @media (max-width: 480px) {
          .stats-tab { padding: 10px 12px; font-size: 13px; }
          .stats-table { font-size: 11px; }
          .stats-table th { font-size: 8px; padding: 7px 8px; letter-spacing: 0.08em; }
          .stats-table td { padding: 8px 8px; }
          .key-stat { font-size: 13px; }
          .stats-summary { gap: 8px; }
        }
      `}</style>

      <div className="stats-page">
        <div className="page-hero">
          <div className="container">
            <div className="section-label">Statistics</div>
            <h1>Stats</h1>
            <p style={{ marginTop: 14, fontSize: 16, color: 'rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)))', fontFamily: 'Outfit, sans-serif' }}>
              Batting, bowling, and fielding figures for all players.
            </p>
          </div>
        </div>

        <div className="container" style={{ paddingBottom: 80 }}>
          {viewSwitch}

          {/* Category filter */}
          <div className="cat-filter">
            {(['senior', 'junior'] as TeamCategory[]).map(c => (
              <button
                key={c}
                className={`cat-btn${category === c ? ` active-${c}` : ''}`}
                onClick={() => setCategory(c)}
              >
                <span className={`cat-dot cat-dot-${c}`} />
                {c === 'senior' ? 'Senior' : 'Junior'}
              </button>
            ))}
          </div>

          <TeamFilter options={options} value={chosen} onChange={id => { setTeamId(id); setSelectedCompId(null) }} />

          {/* Tabs */}
          <div className="stats-tabs-scroll">
            <div className="stats-tabs">
              <button className={`stats-tab${tab === 'batting'  ? ' active' : ''}`} onClick={() => setTab('batting')}>
                <span className="stats-tab-icon">🏏</span> Batting
              </button>
              <button className={`stats-tab${tab === 'bowling'  ? ' active' : ''}`} onClick={() => setTab('bowling')}>
                <span className="stats-tab-icon">⚾</span> Bowling
              </button>
              <button className={`stats-tab${tab === 'fielding' ? ' active' : ''}`} onClick={() => setTab('fielding')}>
                <span className="stats-tab-icon">🧤</span> Fielding
              </button>
            </div>
          </div>

          {/* Filters */}
          <div className="stats-filters">
            <div className="stats-filter-row">
              <span className="filter-label">Season</span>
              <button
                className={`season-tab${selectedSeasonId === 'career' ? ' active' : ''}`}
                onClick={() => setSelectedSeasonId('career')}
              >All Time</button>
              {seasons.map(s => (
                <button
                  key={s.id}
                  className={`season-tab${selectedSeasonId === s.id ? ' active' : ''}`}
                  onClick={() => setSelectedSeasonId(s.id)}
                >
                  {s.name}{s.is_active ? ' ★' : ''}
                </button>
              ))}
            </div>

            {!chosen && visibleComps.length > 0 && (
              <div className="stats-filter-row">
                <span className="filter-label">League</span>
                {visibleComps.map(c => (
                  <button
                    key={c.id}
                    className={`comp-tab${selectedCompId === c.id ? ' active' : ''}`}
                    onClick={() => setSelectedCompId(p => p === c.id ? null : c.id)}
                    title={c.type}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}

            <div className="stats-filter-row">
              <span className="filter-label">Player</span>
              <div className="stats-search-wrap">
                <span className="stats-search-icon">🔍</span>
                <input
                  type="text"
                  className="stats-search"
                  aria-label="Search players" placeholder="Search player…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '56px 0', color: 'rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)))', fontFamily: 'Outfit, sans-serif', fontSize: 14 }}>
              Loading stats…
            </div>
          ) : (
            <>
              {/* Summary cards */}
              {tab === 'batting' && batting.length > 0 && (
                <div className="stats-summary">
                  <div className="summary-card">
                    <div className="summary-val">{rows.reduce((s, r) => s + (Number(r.total_runs) || 0), 0)}</div>
                    <div className="summary-lbl">Total Runs</div>
                  </div>
                  <div className="summary-card">
                    <div className="summary-val">{Math.max(0, ...rows.map(r => Number(r.highest_score) || 0)) || '—'}</div>
                    <div className="summary-lbl">High Score</div>
                  </div>
                  <div className="summary-card">
                    <div className="summary-val">{rows.reduce((s, r) => s + (Number(r.fifties) || 0), 0)}</div>
                    <div className="summary-lbl">Half Centuries</div>
                  </div>
                  <div className="summary-card">
                    <div className="summary-val">{rows.reduce((s, r) => s + (Number(r.hundreds) || 0), 0)}</div>
                    <div className="summary-lbl">Centuries</div>
                  </div>
                </div>
              )}

              {tab === 'bowling' && bowling.length > 0 && (
                <div className="stats-summary">
                  <div className="summary-card">
                    <div className="summary-val">{rows.reduce((s, r) => s + (Number(r.wickets) || 0), 0)}</div>
                    <div className="summary-lbl">Total Wickets</div>
                  </div>
                  <div className="summary-card">
                    <div className="summary-val">{overs(rows.reduce((s, r) => s + (Number(r.legal_balls) || 0), 0))}</div>
                    <div className="summary-lbl">Overs Bowled</div>
                  </div>
                  <div className="summary-card">
                    <div className="summary-val">{rows.reduce((s, r) => s + (Number(r.maidens) || 0), 0)}</div>
                    <div className="summary-lbl">Maidens</div>
                  </div>
                  <div className="summary-card">
                    <div className="summary-val">{rows.reduce((s, r) => s + (Number(r.wides) || 0) + (Number(r.no_balls) || 0), 0)}</div>
                    <div className="summary-lbl">Extras (Wd+NB)</div>
                  </div>
                </div>
              )}

              {tab === 'fielding' && fielding.length > 0 && (
                <>
                  <div className="stats-summary">
                    <div className="summary-card">
                      <div className="summary-val">{rows.reduce((s, r) => s + (Number(r.total_dismissals) || 0), 0)}</div>
                      <div className="summary-lbl">Total Dismissals</div>
                    </div>
                    <div className="summary-card">
                      <div className="summary-val">{rows.reduce((s, r) => s + (Number(r.catches) || 0), 0)}</div>
                      <div className="summary-lbl">Catches</div>
                    </div>
                    <div className="summary-card">
                      <div className="summary-val">{rows.reduce((s, r) => s + (Number(r.stumpings) || 0), 0)}</div>
                      <div className="summary-lbl">Stumpings</div>
                    </div>
                    <div className="summary-card">
                      <div className="summary-val">{rows.reduce((s, r) => s + (Number(r.run_outs) || 0), 0)}</div>
                      <div className="summary-lbl">Run Outs</div>
                    </div>
                  </div>
                  <div className="fielding-note">
                    <strong>Note:</strong> Fielding stats only include dismissals where the fielder was explicitly recorded during scoring. Ct = outfield catches &nbsp;·&nbsp; C&B = caught &amp; bowled &nbsp;·&nbsp; St = stumpings &nbsp;·&nbsp; RO = run outs.
                  </div>
                </>
              )}

              {/* Table */}
              <div className="stats-panel">
                <div className="stats-panel-header">
                  <div className="stats-panel-title">
                    {tab === 'batting' ? '🏏 Batting' : tab === 'bowling' ? '⚾ Bowling' : '🧤 Fielding'}
                    {selectedCompId && visibleComps.find(c => c.id === selectedCompId) && (
                      <span style={{ fontFamily: 'Outfit', fontSize: 12, fontWeight: 600, color: 'rgb(var(--c-sky))', marginLeft: 8 }}>
                        · {visibleComps.find(c => c.id === selectedCompId)!.name}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {tab !== 'fielding' && (
                      <button
                        onClick={() => setShowAllCols(v => !v)}
                        style={{
                          fontFamily: 'Outfit, sans-serif', fontSize: 11, fontWeight: 600,
                          color: showAllCols ? 'rgb(var(--c-blue-bright))' : 'rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k)))',
                          background: showAllCols ? 'rgba(37,99,235,0.15)' : 'transparent',
                          border: `1px solid ${showAllCols ? 'rgb(var(--c-blue-mid) / 0.4)' : 'rgb(var(--c-blue-mid) / 0.15)'}`,
                          borderRadius: 6, padding: '4px 10px', cursor: 'pointer',
                          letterSpacing: '0.04em', transition: 'all 0.15s', whiteSpace: 'nowrap',
                        }}
                      >
                        {showAllCols ? 'Fewer columns' : 'All columns'}
                      </button>
                    )}
                    <div className="stats-panel-count">
                      {rows.length} player{rows.length !== 1 ? 's' : ''}{search && ` matching "${search}"`}
                    </div>
                  </div>
                </div>

                {rows.length === 0 ? (
                  <div className="empty-stats">
                    {search
                      ? `No players found matching "${search}"`
                      : 'No data yet. Stats appear once matches are scored.'}
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="stats-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th className="player-col">Player</th>
                          {cols.map(c => (
                            <th
                              key={c.key}
                              className={sortKey === c.key ? 'sorted' : ''}
                              onClick={() => toggleSort(c.key)}
                              title={c.title}
                            >
                              {c.label}
                              {sortKey === c.key && (
                                <span className="sort-arrow">{sortDir === 'desc' ? '↓' : '↑'}</span>
                              )}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((p: any, i: number) => (
                          <tr key={p.player_id ?? i}>
                            <td>
                              <span className={`rank-cell ${i === 0 ? 'rank-1' : i === 1 ? 'rank-2' : i === 2 ? 'rank-3' : 'rank-n'}`}>
                                {i + 1}
                              </span>
                            </td>
                            <td className="player-col player-name-cell">
                              <Link href={`/players/${p.player_id}`} className="player-link">
                                {p.player_name}
                              </Link>
                            </td>

                            {tab === 'batting' && <>
                              <td>{fmt(p.matches, 0)}</td>
                              <td>{fmt(p.innings, 0)}</td>
                              {showAllCols && <td>{fmt(p.not_outs, 0)}</td>}
                              <td><span className="key-stat">{fmt(p.total_runs, 0)}</span></td>
                              <td>{fmt(p.highest_score, 0)}</td>
                              <td>{fmt(p.average)}</td>
                              <td>{fmt(p.strike_rate)}</td>
                              <td>{fmt(p.fifties, 0)}</td>
                              {showAllCols && <td>{fmt(p.hundreds, 0)}</td>}
                              {showAllCols && <td>{fmt(p.ducks, 0)}</td>}
                              {showAllCols && <td>{fmt(p.fours, 0)}</td>}
                              {showAllCols && <td>{fmt(p.sixes, 0)}</td>}
                              {showAllCols && <td>{fmt(p.balls_faced, 0)}</td>}
                              {showAllCols && <td>{fmt(p.balls_per_boundary, 1)}</td>}
                            </>}

                            {tab === 'bowling' && <>
                              <td>{fmt(p.matches, 0)}</td>
                              <td>{overs(p.legal_balls)}</td>
                              {showAllCols && <td>{fmt(p.maidens, 0)}</td>}
                              <td><span className="key-stat">{fmt(p.wickets, 0)}</span></td>
                              <td>{fmt(p.runs_conceded, 0)}</td>
                              <td><span className="best-figures">{bestFigures(p.best_bowling_wickets, p.best_bowling_runs)}</span></td>
                              <td>{fmt(p.bowling_avg)}</td>
                              <td>{fmt(p.economy)}</td>
                              {showAllCols && <td>{fmt(p.wd_po)}</td>}
                              {showAllCols && <td>{fmt(p.nb_po)}</td>}
                              {showAllCols && <td>{fmt(p.bdry_po)}</td>}
                            </>}

                            {tab === 'fielding' && <>
                              <td>{fmt(p.matches, 0)}</td>
                              <td><span className="key-stat">{fmt(p.total_dismissals, 0)}</span></td>
                              <td>{fmt(p.catches, 0)}</td>
                              <td>{fmt(p.caught_bowled, 0)}</td>
                              <td>{fmt(p.stumpings, 0)}</td>
                              <td>{fmt(p.run_outs, 0)}</td>
                            </>}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
