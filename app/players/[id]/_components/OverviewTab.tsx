import StatTile from '@/components/ui/StatTile'
import { ListGroup, ListRow } from '@/components/ui/ListRow'
import Badge from '@/components/ui/Badge'
import { useClub } from '@/components/layout/SessionProvider'
import { dayText } from '@/lib/matches-list'
import type { ProfileState } from '../_lib/usePlayerProfile'
import s from './overview.module.css'

const fmt = (n: number | null | undefined, digits = 2) => (n == null ? '–' : Number(n).toFixed(digits).replace(/\.00$/, ''))

/** Overview (redesign §5.4): career figures in plain words, the last five innings and recent matches. */
export function OverviewTab({ p }: { p: ProfileState }) {
  const club = useClub()
  const { careerBat, careerBowl, careerField, filteredBattingLog, filteredBowlingLog, matchResultMap, matchOutcomeMap } = p
  const lastFive = filteredBattingLog.slice(0, 5).reverse()
  const top = Math.max(1, ...lastFive.map((i) => i.runs ?? 0))
  const recent = [...new Map([...filteredBattingLog, ...filteredBowlingLog]
    .filter((i) => i.match_id).map((i) => [i.match_id as string, i])).values()]
    .sort((a, b) => (b.match_date ?? '').localeCompare(a.match_date ?? '')).slice(0, 5)

  if (!careerBat && !careerBowl && !careerField) return <p className={s.empty}>No matches scored yet.</p>
  return (
    <div className={s.wrap}>
      {careerBat && (
        <section aria-labelledby="ov-bat">
          <h2 id="ov-bat" className={s.heading}>Batting</h2>
          <div className={s.tiles}>
            <StatTile value={careerBat.total_runs} label={`runs in ${careerBat.innings} ${careerBat.innings === 1 ? 'innings' : 'innings'}`} />
            <StatTile value={careerBat.highest_score ?? '–'} label="best score" />
            <StatTile value={fmt(careerBat.average)} label="runs per dismissal" term="Batting average (Avg)" />
            <StatTile value={fmt(careerBat.strike_rate, 1)} label="runs per 100 balls" term="Strike rate (SR)" />
          </div>
        </section>
      )}
      {careerBowl && careerBowl.legal_balls > 0 && (
        <section aria-labelledby="ov-bowl">
          <h2 id="ov-bowl" className={s.heading}>Bowling</h2>
          <div className={s.tiles}>
            <StatTile value={careerBowl.wickets} label={`wickets in ${careerBowl.matches} ${careerBowl.matches === 1 ? 'match' : 'matches'}`} />
            <StatTile value={careerBowl.best_bowling_wickets != null ? `${careerBowl.best_bowling_wickets}/${careerBowl.best_bowling_runs}` : '–'} label="best bowling" />
            <StatTile value={fmt(careerBowl.economy)} label="runs per over" term="Economy (Econ)" />
            <StatTile value={careerBowl.wickets ? fmt(careerBowl.legal_balls / careerBowl.wickets, 1) : '–'} label="balls per wicket" term="Strike rate" />
          </div>
        </section>
      )}
      {careerField && careerField.total_dismissals > 0 && (
        <p className={s.line}>In the field: {careerField.catches} {careerField.catches === 1 ? 'catch' : 'catches'}, {careerField.run_outs} run {careerField.run_outs === 1 ? 'out' : 'outs'}{careerField.stumpings ? `, ${careerField.stumpings} ${careerField.stumpings === 1 ? 'stumping' : 'stumpings'}` : ''}.</p>
      )}

      {lastFive.length > 0 && (
        <section aria-labelledby="ov-five">
          <h2 id="ov-five" className={s.heading}>Last {lastFive.length} innings</h2>
          <ol className={s.bars}>
            {lastFive.map((i, n) => (
              <li key={`${i.match_id}-${n}`} className={s.bar}>
                <span className={s.barTrack}><span className={s.barFill} style={{ height: `${Math.max(4, ((i.runs ?? 0) / top) * 100)}%` }} /></span>
                <span className={s.barValue}>{i.runs ?? 0}{i.dismissal_type ? '' : '*'}</span>
                <span className={s.barLabel}>{i.opposition_name ?? ''}</span>
              </li>
            ))}
          </ol>
          <p className={s.note}>* not out</p>
        </section>
      )}

      {recent.length > 0 && (
        <section>
          <h2 className={s.heading}>Recent matches</h2>
          <ListGroup label="Recent matches">
            {recent.map((i) => {
              const id = i.match_id as string
              const result = matchResultMap[id]
              return (
                <ListRow key={id} href={`/matches/${id}`} title={`v ${i.opposition_name ?? 'Opposition'}`}
                  detail={[i.match_date ? dayText(i.match_date, club.timezone) : null, result].filter(Boolean).join(' · ')}
                  badge={matchOutcomeMap[id] ? <Badge tone={matchOutcomeMap[id].tone}>{matchOutcomeMap[id].word}</Badge> : undefined} />
              )
            })}
          </ListGroup>
        </section>
      )}
    </div>
  )
}
