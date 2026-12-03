import type { BattingLine, BowlingLine, InningsPublic, LiveInningsState, MatchWithRefs } from '@/lib/db/cricket'
import { generateMatchReport, type InningsSummary, type MatchSummary } from './reportGenerator'

export type ReportInput = {
  match: Pick<MatchWithRefs, 'match_date' | 'our_team_side' | 'result_text' | 'opponent' | 'ground' | 'competition'>
  innings: Pick<InningsPublic, 'id' | 'innings_number' | 'batting_side'>[]
  batting: BattingLine[]
  bowling: BowlingLine[]
  states: LiveInningsState[]
  clubName: string
  clubShortName: string
}

export function oversFromBalls(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`
}

function summariseInnings(inn: ReportInput['innings'][number], i: ReportInput, teamName: string): InningsSummary {
  const state = i.states.find(s => s.innings_id === inn.id)
  const batters = i.batting.filter(b => b.innings_id === inn.id && (b.balls_faced ?? 0) + (b.runs ?? 0) > 0)
  const bowlers = i.bowling.filter(b => b.innings_id === inn.id && (b.legal_balls ?? 0) > 0)
  const name = (x: { player_name: string | null; opposition_name: string }) => x.player_name ?? x.opposition_name ?? 'Unknown'

  const topBatters = [...batters].sort((a, b) => (b.runs ?? 0) - (a.runs ?? 0)).slice(0, 3).map(b => ({
    name: name(b), runs: b.runs ?? 0, balls: b.balls_faced ?? 0, fours: b.fours ?? 0, sixes: b.sixes ?? 0, isOut: !b.not_out,
  }))
  const topBowlers = [...bowlers]
    .sort((a, b) => (b.wickets ?? 0) - (a.wickets ?? 0) || (a.runs_conceded ?? 0) - (b.runs_conceded ?? 0))
    .slice(0, 3)
    .map(b => ({ name: name(b), overs: oversFromBalls(b.legal_balls ?? 0), wickets: b.wickets ?? 0, runs: b.runs_conceded ?? 0 }))

  return {
    battingSide: inn.batting_side,
    battingTeamName: teamName,
    total: state?.total_runs ?? 0,
    wickets: state?.wickets ?? 0,
    overs: oversFromBalls(state?.legal_balls ?? 0),
    topBatters,
    topBowlers,
    extras: (state?.extras_byes ?? 0) + (state?.extras_leg_byes ?? 0) + (state?.extras_no_balls ?? 0) + (state?.extras_wides ?? 0),
    fifties: batters.filter(b => (b.runs ?? 0) >= 50 && (b.runs ?? 0) < 100).length,
    hundreds: batters.filter(b => (b.runs ?? 0) >= 100).length,
  }
}

/** Builds the plain-text match report from scorecard views (no engine replay). */
export function buildReportFromScorecard(i: ReportInput): string {
  const opponentName = i.match.opponent?.canonical_name ?? 'Opponents'
  const ordered = [...i.innings].sort((a, b) => a.innings_number - b.innings_number)
  const summary: MatchSummary = {
    matchDate: i.match.match_date,
    ground: i.match.ground?.name ?? null,
    competition: i.match.competition?.name ?? null,
    opponentName,
    ourTeamSide: i.match.our_team_side,
    resultText: i.match.result_text ?? null,
    innings: ordered.map(inn => summariseInnings(inn, i, inn.batting_side === i.match.our_team_side ? i.clubShortName : opponentName)),
    clubName: i.clubName,
    clubShortName: i.clubShortName,
  }
  return generateMatchReport(summary)
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Paragraphs (blank-line separated) to HTML. The caller still sanitises on save. */
export function reportTextToHtml(text: string): string {
  return text.split(/\n\n+/).filter(p => p.trim()).map(p => `<p>${esc(p)}</p>`).join('')
}
