import { describe, expect, it } from 'vitest'
import { buildReportFromScorecard, oversFromBalls, reportTextToHtml, type ReportInput } from '../scorecardReport'

const base = (over: Partial<ReportInput> = {}): ReportInput => ({
  match: {
    match_date: '2026-03-14', our_team_side: 'home', result_text: 'Riverside won by 20 runs',
    opponent: { canonical_name: 'Rivals CC' }, ground: { name: 'Main Oval' }, competition: { name: 'Premier League' },
  } as ReportInput['match'],
  innings: [
    { id: 'i1', innings_number: 1, batting_side: 'home' },
    { id: 'i2', innings_number: 2, batting_side: 'away' },
  ],
  batting: [
    { innings_id: 'i1', player_name: 'A Smith', runs: 62, balls_faced: 40, fours: 6, sixes: 2, not_out: false, opposition_name: '' },
    { innings_id: 'i1', player_name: 'B Jones', runs: 12, balls_faced: 15, fours: 1, sixes: 0, not_out: true, opposition_name: '' },
  ] as ReportInput['batting'],
  bowling: [
    { innings_id: 'i2', player_name: 'C Bowler', legal_balls: 24, wickets: 3, runs_conceded: 20, opposition_name: '' },
  ] as ReportInput['bowling'],
  states: [
    { innings_id: 'i1', total_runs: 150, wickets: 6, legal_balls: 120, extras_wides: 3, extras_byes: 0, extras_leg_byes: 0, extras_no_balls: 1 },
    { innings_id: 'i2', total_runs: 130, wickets: 10, legal_balls: 110 },
  ] as ReportInput['states'],
  clubName: 'Riverside Cricket Club', clubShortName: 'RCC',
  ...over,
})

describe('scorecard report', () => {
  it('formats overs from legal balls', () => {
    expect(oversFromBalls(110)).toBe('18.2')
    expect(oversFromBalls(0)).toBe('0.0')
  })
  it('uses the club name from settings and scorecard figures', () => {
    const r = buildReportFromScorecard(base())
    expect(r).toContain('Riverside Cricket Club')
    expect(r).not.toContain('Bedfordview')
    expect(r).toContain('Rivals CC')
    expect(r).toContain('150/6 (20.0 overs)')
    expect(r).toContain('A Smith')
    expect(r).toContain('RCC')
  })
  it('turns paragraphs into escaped html', () => {
    expect(reportTextToHtml('a <b>\n\nc & d')).toBe('<p>a &lt;b&gt;</p><p>c &amp; d</p>')
  })
})
