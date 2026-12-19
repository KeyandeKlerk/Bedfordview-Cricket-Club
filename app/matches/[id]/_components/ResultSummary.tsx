import Link from 'next/link'
import StatTile from '@/components/ui/StatTile'
import { inningsTeamName } from '@/lib/cricket/match-label'
import { matchStars } from '@/lib/cricket/match-stars'
import { partnershipName, type Partnership } from '@/lib/cricket/partnerships'
import s from './match-page.module.css'

type Bat = { match_player_id: string | null; player_name: string | null; runs: number | null; balls_faced: number | null; not_out: boolean | null }
type Bowl = { match_player_id: string | null; player_name: string | null; wickets: number | null; runs_conceded: number | null; legal_balls: number | null }
type Innings = {
  inn: { id: string; batting_side: string; bonus_runs: number | null }
  state: { totalRuns: number; wickets: number; oversDisplay: string }
  partnerships: Partnership[]
  batting: Bat[]
  bowling: Bowl[]
}

/** Summary tab: stars of the match, then the top three batters and two bowlers of each innings, then a link to the full card. */
export default function ResultSummary({ match, innings, clubShortName, clubPlayerNames }: {
  match: { id: string; our_team_side: string; opponent?: { canonical_name: string } | null }
  innings: Innings[]
  clubShortName: string
  clubPlayerNames: Set<string>
}) {
  const stars = matchStars(innings)
  const short = (name: string) => partnershipName(name, clubPlayerNames.has(name))
  return (
    <div className={s.summary}>
      {(stars.topBat || stars.bestBowl || stars.topPartnership) && (
        <section aria-label="Stars of the match" className={s.stars}>
          {stars.topBat && <StatTile value={`${stars.topBat.runs}${stars.topBat.notOut ? '*' : ''}`} label={`${stars.topBat.name}, top score (${stars.topBat.balls} balls)`} />}
          {stars.bestBowl && <StatTile value={`${stars.bestBowl.wickets}/${stars.bestBowl.runs}`} label={`${stars.bestBowl.name}, best bowling`} />}
          {stars.topPartnership && <StatTile value={stars.topPartnership.runs} label={`${short(stars.topPartnership.batter1)} and ${short(stars.topPartnership.batter2)}, top partnership`} />}
        </section>
      )}

      {innings.map(({ inn, state, batting, bowling }) => {
        const bats = [...batting].filter((b) => (b.balls_faced ?? 0) > 0 || (b.runs ?? 0) > 0).sort((a, b) => (b.runs ?? 0) - (a.runs ?? 0)).slice(0, 3)
        const bowls = [...bowling].sort((a, b) => (b.wickets ?? 0) - (a.wickets ?? 0) || (a.runs_conceded ?? 0) - (b.runs_conceded ?? 0)).slice(0, 2)
        return (
          <section key={inn.id} className={s.inningsCard} aria-label={`${inningsTeamName(inn.batting_side, match, clubShortName)} innings`}>
            <h2 className={s.inningsHead}>
              <span>{inningsTeamName(inn.batting_side, match, clubShortName)}</span>
              <span className={s.inningsScore}>{state.totalRuns + (inn.bonus_runs ?? 0)}/{state.wickets} <small>({state.oversDisplay} ov)</small></span>
            </h2>
            <div className={s.twoCol}>
              <table className={s.mini}>
                <thead><tr><th scope="col">Batting</th><th scope="col">R</th><th scope="col">B</th></tr></thead>
                <tbody>
                  {bats.map((b) => <tr key={b.match_player_id ?? b.player_name}><td>{b.player_name}{b.not_out ? '*' : ''}</td><td>{b.runs}</td><td>{b.balls_faced}</td></tr>)}
                </tbody>
              </table>
              <table className={s.mini}>
                <thead><tr><th scope="col">Bowling</th><th scope="col">O</th><th scope="col">W-R</th></tr></thead>
                <tbody>
                  {bowls.map((b) => (
                    <tr key={b.match_player_id ?? b.player_name}>
                      <td>{b.player_name}</td><td>{Math.floor((b.legal_balls ?? 0) / 6)}.{(b.legal_balls ?? 0) % 6}</td><td>{b.wickets}-{b.runs_conceded}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
      <Link href={`/matches/${match.id}?tab=scorecard`} className={s.fullLink} scroll={false}>Full scorecard</Link>
    </div>
  )
}
