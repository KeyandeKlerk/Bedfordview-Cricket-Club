import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings } from '@/lib/db/club'
import { allStatsRows, bestBowlingInnings, careerBatting, careerBattingTotals, careerBowling, careerBowlingTotals } from '@/lib/db/stats'
import { fmt, overs } from '@/lib/stats/formatters'
import PageHeader from '@/components/ui/PageHeader'
import { ListGroup, ListRow } from '@/components/ui/ListRow'
import RecordsFilters from './RecordsFilters'
import { getWords } from '@/lib/wording-server'

// ── Page ──────────────────────────────────────────────────────────────────────

/** The Records view of /stats: all-time bests. */
export default async function RecordsContent({ category, viewSwitch, showCategory = false }: { category?: string; viewSwitch: React.ReactNode; showCategory?: boolean }) {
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

  const age = showCategory ? <RecordsFilters /> : null
  return (
    <div className="page">
      <div className="container" style={{ paddingBottom: 80 }}>
        <PageHeader title="Stats" description={`${w.Org} records: the all-time bests for ${clubName}.`} />
        <div className="rec-filters">{viewSwitch}{age}</div>
        <div className="rec-grid">
          <ListGroup heading="Most runs" label="Most runs, all time">
            {rs.length === 0 ? <li className="rec-empty">No batting records yet.</li> : rs.map((p, i) => (
              <ListRow key={`${p.player_id}-${i}`} href={`/players/${p.player_id}`} leading={<span className="rec-rank">{i + 1}</span>}
                title={p.player_name} detail={`${p.innings} innings · best ${p.highest_score ?? '—'} · ${fmt(p.average, 1)} per dismissal`} value={p.total_runs} />
            ))}
          </ListGroup>
          <ListGroup heading="Highest scores" label="Highest scores, all time">
            {hs.length === 0 ? <li className="rec-empty">No batting records yet.</li> : hs.map((p, i) => (
              <ListRow key={`${p.player_id}-${i}`} href={`/players/${p.player_id}`} leading={<span className="rec-rank">{i + 1}</span>}
                title={p.player_name} detail={`${p.innings} innings · ${fmt(p.average, 1)} per dismissal`} value={p.highest_score ?? '—'} />
            ))}
          </ListGroup>
          <ListGroup heading="Most wickets" label="Most wickets, all time">
            {wt.length === 0 ? <li className="rec-empty">No bowling records yet.</li> : wt.map((p, i) => (
              <ListRow key={`${p.player_id}-${i}`} href={`/players/${p.player_id}`} leading={<span className="rec-rank">{i + 1}</span>}
                title={p.player_name} detail={`${fmt(p.average, 1)} runs per wicket · ${fmt(p.economy, 1)} runs per over`} value={p.wickets} />
            ))}
          </ListGroup>
          <ListGroup heading="Best bowling in a match" label="Best bowling in a match">
            {bb.length === 0 ? <li className="rec-empty">No bowling records yet.</li> : bb.map((p, i) => (
              <ListRow key={`${p.innings_id}-${i}`} href={`/players/${p.player_id}`} leading={<span className="rec-rank">{i + 1}</span>}
                title={p.player_name} detail={`${overs(p.legal_balls)} overs`} value={`${p.wickets}/${p.runs_conceded}`} />
            ))}
          </ListGroup>
        </div>
      </div>
      <style>{`
        .rec-filters { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; }
        .rec-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 24px; margin-top: 8px; }
        .rec-rank { width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--accent-dim); color: var(--text); font-size: 13px; font-weight: 700; }
        .rec-empty { padding: 16px; color: var(--muted); }
        @media (max-width: 400px) { .rec-grid { grid-template-columns: 1fr; } }
      `}</style>
    </div>
  )
}
