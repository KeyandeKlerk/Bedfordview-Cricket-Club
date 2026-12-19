'use client'
import { createBrowserDb } from '@/lib/supabase/browser'
import { PAGE_SIZE } from '@/lib/db/paging'
import { teamOptions } from '@/components/TeamFilter'
import { listSeasons, listCompetitions, listPublicTeams, type PublicTeam } from '@/lib/db/club'
import {
  careerBatting, careerBowling, careerFielding, seasonBatting, seasonBowling, seasonFielding,
  competitionBatting, competitionBowling, competitionFielding, teamBatting, teamBowling, teamFielding,
} from '@/lib/db/stats'
import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { overs, fmt, bestFigures, BATTING_COLS, BOWLING_COLS, FIELDING_COLS } from '@/lib/stats/formatters'
import PageHeader from '@/components/ui/PageHeader'
import Segmented from '@/components/ui/Segmented'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { Input, Select } from '@/components/ui/Field'
import { ListGroup, ListRow } from '@/components/ui/ListRow'
import s from './stats.module.css'

interface Season      { id: string; name: string; is_active: boolean }
interface Competition { id: string; name: string; season_id: string; type: string; category: string }

type Tab     = 'batting' | 'bowling' | 'fielding'
type SortDir = 'asc' | 'desc'
type TeamCategory = 'senior' | 'junior'
type Row = any

const TAB_DEFAULTS: Record<Tab, string> = { batting: 'total_runs', bowling: 'wickets', fielding: 'total_dismissals' }
const TAB_LABELS: Record<Tab, string> = { batting: 'Batting', bowling: 'Bowling', fielding: 'Fielding' }
const BATTING_CORE_KEYS = new Set(['matches', 'innings', 'total_runs', 'highest_score', 'average', 'strike_rate', 'fifties'])
const BOWLING_CORE_KEYS = new Set(['matches', 'legal_balls', 'wickets', 'runs_conceded', 'best_bowling', 'bowling_avg', 'economy'])

/**
 * Stats > Leaders (redesign §5.5): one filter row (season, competition, team, age group), the top five per
 * discipline, and "See all" for the full sortable table. With children protected, junior teams and leagues are not
 * offered (their players are of one age group); the stats views apply the same rule.
 */
export default function StatsContent({ initialCategory = 'senior', initialTeam = '', juniorLists = true, showCategory = true, viewSwitch = null }: {
  initialCategory?: TeamCategory; initialTeam?: string; juniorLists?: boolean; showCategory?: boolean; viewSwitch?: React.ReactNode
}) {
  const [category, setCategory]         = useState<TeamCategory>(initialCategory)
  const [seasons, setSeasons]           = useState<Season[]>([])
  const [competitions, setCompetitions] = useState<Competition[]>([])
  const [selectedSeasonId, setSelectedSeasonId] = useState<string | 'career'>('career')
  const [selectedCompId, setSelectedCompId]     = useState<string | null>(null)

  const [teams, setTeams] = useState<PublicTeam[]>([])
  const [teamId, setTeamId] = useState(initialTeam)
  const listsOff = category === 'junior' && !juniorLists
  const options = useMemo(() => listsOff ? [] : teamOptions(teams, category, new Set(teams.map(t => t.id))), [teams, category, listsOff])
  const chosen = options.find(t => t.id === teamId)?.id ?? ''

  const [table, setTable]       = useState<Tab | null>(null) // null = the leaders lists
  const [batting, setBatting]   = useState<Row[]>([])
  const [bowling, setBowling]   = useState<Row[]>([])
  const [fielding, setFielding] = useState<Row[]>([])
  const [loading, setLoading]   = useState(true)

  const [search, setSearch]       = useState('')
  const [sortKey, setSortKey]     = useState<string>('total_runs')
  const [sortDir, setSortDir]     = useState<SortDir>('desc')
  const [showAllCols, setShowAllCols] = useState(false)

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
        const active = sList.find((x: Season) => x.is_active)
        setSelectedSeasonId(active ? active.id : 'career')
      } catch {
        setSeasons([])
        setCompetitions([])
      }
    }
    init()
  }, [initialTeam])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the dependent filter
  useEffect(() => { setSelectedCompId(null) }, [selectedSeasonId, category])

  const tab: Tab = table ?? 'batting'
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset sort when the table changes
    setSortKey(TAB_DEFAULTS[tab])
    setSortDir('desc')
    setShowAllCols(false)
  }, [tab])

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
          ;[b, w, f] = await Promise.all([all(p => teamBatting(db, o(p))), all(p => teamBowling(db, o(p))), all(p => teamFielding(db, o(p)))])
        } else if (selectedCompId) {
          const o = (page: number) => ({ competitionId: selectedCompId, page })
          ;[b, w, f] = await Promise.all([all(p => competitionBatting(db, o(p))), all(p => competitionBowling(db, o(p))), all(p => competitionFielding(db, o(p)))])
        } else if (selectedSeasonId === 'career') {
          ;[b, w, f] = await Promise.all([all(p => careerBatting(db, { page: p })), all(p => careerBowling(db, { page: p })), all(p => careerFielding(db, { page: p }))])
        } else {
          const o = (page: number) => ({ seasonId: selectedSeasonId, page })
          ;[b, w, f] = await Promise.all([all(p => seasonBatting(db, o(p))), all(p => seasonBowling(db, o(p))), all(p => seasonFielding(db, o(p)))])
        }
        if (cancelled) return
        setBatting(b); setBowling(w); setFielding(f)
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

  const augmented = useMemo((): Record<Tab, Row[]> => ({
    batting: batting.map(r => {
      const bdries = (Number(r.fours) || 0) + (Number(r.sixes) || 0)
      return { ...r, balls_per_boundary: bdries > 0 && r.balls_faced > 0 ? +(r.balls_faced / bdries).toFixed(1) : null }
    }),
    bowling: bowling.map(r => {
      const ovs = r.legal_balls > 0 ? r.legal_balls / 6 : null
      return {
        ...r,
        bowling_avg: r.wickets > 0 && r.runs_conceded != null ? +(r.runs_conceded / r.wickets).toFixed(2) : null,
        best_bowling: Number(r.best_bowling_wickets) > 0 ? r.best_bowling_wickets * 10000 - (r.best_bowling_runs ?? 9999) : -1,
        wd_po: ovs ? +(r.wides / ovs).toFixed(2) : null,
        nb_po: ovs ? +(r.no_balls / ovs).toFixed(2) : null,
        bdry_po: ovs && r.boundaries != null ? +(r.boundaries / ovs).toFixed(2) : null,
      }
    }),
    fielding,
  }), [batting, bowling, fielding])

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = q ? augmented[tab].filter((r: Row) => r.player_name?.toLowerCase().includes(q)) : augmented[tab]
    return [...filtered].sort((a: Row, b: Row) => {
      const av = a[sortKey] ?? (sortDir === 'desc' ? -Infinity : Infinity)
      const bv = b[sortKey] ?? (sortDir === 'desc' ? -Infinity : Infinity)
      return sortDir === 'desc' ? bv - av : av - bv
    })
  }, [augmented, tab, search, sortKey, sortDir])

  const top = (t: Tab, key: string) => [...augmented[t]].filter(r => Number(r[key]) > 0).sort((a, b) => Number(b[key]) - Number(a[key])).slice(0, 5)
  const leaders: { tab: Tab; heading: string; rows: Row[]; value: (r: Row) => string; detail: (r: Row) => string }[] = [
    { tab: 'batting', heading: 'Most runs', rows: top('batting', 'total_runs'), value: r => `${r.total_runs}`,
      detail: r => `${r.innings} innings · ${r.average == null ? 'not out yet' : `${fmt(r.average)} per dismissal`}` },
    { tab: 'bowling', heading: 'Most wickets', rows: top('bowling', 'wickets'), value: r => `${r.wickets}`,
      detail: r => `${overs(r.legal_balls)} overs · ${fmt(r.economy)} runs per over` },
    { tab: 'fielding', heading: 'Most dismissals in the field', rows: top('fielding', 'total_dismissals'), value: r => `${r.total_dismissals}`,
      detail: r => `${r.catches + (r.caught_bowled ?? 0)} caught · ${r.run_outs} run out${r.stumpings ? ` · ${r.stumpings} stumped` : ''}` },
  ]

  function toggleSort(key: string) {
    if (sortKey === key) setSortDir(d => d === 'desc' ? 'asc' : 'desc')
    else { setSortKey(key); setSortDir('desc') }
  }

  const allCols = tab === 'batting' ? BATTING_COLS : tab === 'bowling' ? BOWLING_COLS : FIELDING_COLS
  const cols = tab === 'batting' && !showAllCols ? BATTING_COLS.filter(c => BATTING_CORE_KEYS.has(c.key))
    : tab === 'bowling' && !showAllCols ? BOWLING_COLS.filter(c => BOWLING_CORE_KEYS.has(c.key))
    : allCols
  const cell = (p: Row, key: string) => key === 'legal_balls' ? overs(p.legal_balls)
    : key === 'best_bowling' ? bestFigures(p.best_bowling_wickets, p.best_bowling_runs)
    : fmt(p[key], ['average', 'strike_rate', 'bowling_avg', 'economy', 'wd_po', 'nb_po', 'bdry_po'].includes(key) ? 2 : key === 'balls_per_boundary' ? 1 : 0)
  const compName = selectedCompId ? visibleComps.find(c => c.id === selectedCompId)?.name : null

  return (
    <div className="page">
      <div className="container" style={{ paddingBottom: 80 }}>
        <PageHeader title="Stats" description="Batting, bowling and fielding figures." />
        {viewSwitch}

        <div className={s.filters}>
          <Select label="Season" value={selectedSeasonId} onChange={e => setSelectedSeasonId(e.target.value)}
            options={[{ value: 'career', label: 'All seasons' }, ...seasons.map(x => ({ value: x.id, label: x.name }))]} />
          {!chosen && visibleComps.length > 0 && (
            <Select label="Competition" value={selectedCompId ?? ''} onChange={e => setSelectedCompId(e.target.value || null)}
              options={[{ value: '', label: 'All competitions' }, ...visibleComps.map(c => ({ value: c.id, label: c.name }))]} />
          )}
          {(options.length >= 2 || chosen) && (
            <Select label="Team" value={chosen} onChange={e => { setTeamId(e.target.value); setSelectedCompId(null) }}
              options={[{ value: '', label: 'All teams' }, ...options.map(t => ({ value: t.id, label: t.name }))]} />
          )}
          {showCategory && (
            <Select label="Age" value={category} onChange={e => setCategory(e.target.value as TeamCategory)}
              options={[{ value: 'senior', label: 'Senior' }, { value: 'junior', label: 'Junior' }]} />
          )}
        </div>

        {loading ? (
          <p className={s.loading}>Loading stats…</p>
        ) : table === null ? (
          augmented.batting.length + augmented.bowling.length + augmented.fielding.length === 0 ? (
            <EmptyState icon="trophy">No figures yet. They appear once matches are scored.</EmptyState>
          ) : (
            <div className={s.leaders}>
              {leaders.map(l => (
                <div key={l.tab} className={s.leaderGroup}>
                  <ListGroup heading={l.heading}>
                    {l.rows.length === 0
                      ? <li className={s.none}>Nobody yet.</li>
                      : l.rows.map((r, i) => (
                        <ListRow key={r.player_id ?? i} href={r.player_id ? `/players/${r.player_id}` : undefined}
                          leading={<span className={s.rank}>{i + 1}</span>} title={r.player_name} detail={l.detail(r)} value={l.value(r)} />
                      ))}
                  </ListGroup>
                  <Button variant="quiet" onClick={() => setTable(l.tab)}>See all {TAB_LABELS[l.tab].toLowerCase()}</Button>
                </div>
              ))}
            </div>
          )
        ) : (
          <section aria-label={`${TAB_LABELS[tab]} table`}>
            <div className={s.tableBar}>
              <Button variant="quiet" onClick={() => { setTable(null); setSearch('') }}>Back to leaders</Button>
              <Segmented label="Table" value={tab} onChange={v => setTable(v as Tab)}
                options={(['batting', 'bowling', 'fielding'] as Tab[]).map(t => ({ value: t, label: TAB_LABELS[t] }))} />
            </div>
            <div className={s.tableTools}>
              <div className={s.search}><Input label="Find a player" type="search" value={search} onChange={e => setSearch(e.target.value)} autoComplete="off" /></div>
              {tab !== 'fielding' && <Button variant="secondary" onClick={() => setShowAllCols(v => !v)}>{showAllCols ? 'Fewer columns' : 'All columns'}</Button>}
              <span className={s.count}>{rows.length} {rows.length === 1 ? 'player' : 'players'}{compName ? ` · ${compName}` : ''}</span>
            </div>
            {tab === 'fielding' && <p className={s.note}>Only dismissals where the scorer recorded the fielder count.</p>}
            {rows.length === 0 ? (
              <EmptyState icon="search">{search ? `No player called “${search.trim()}”.` : 'No figures yet.'}</EmptyState>
            ) : (
              <div className={s.tableWrap}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col" className={s.playerCol}>Player</th>
                      {cols.map(c => (
                        <th key={c.key} scope="col" title={c.title} aria-sort={sortKey === c.key ? (sortDir === 'desc' ? 'descending' : 'ascending') : undefined}>
                          <button type="button" className={s.sort} onClick={() => toggleSort(c.key)}>
                            {c.label}{sortKey === c.key && <span aria-hidden="true">{sortDir === 'desc' ? ' ↓' : ' ↑'}</span>}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p: Row, i: number) => (
                      <tr key={p.player_id ?? i}>
                        <td className={s.rankCell}>{i + 1}</td>
                        <td className={s.playerCol}>{p.player_id ? <Link href={`/players/${p.player_id}`}>{p.player_name}</Link> : p.player_name}</td>
                        {cols.map(c => <td key={c.key} className={'primary' in c && c.primary ? s.primary : undefined}>{cell(p, c.key)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
