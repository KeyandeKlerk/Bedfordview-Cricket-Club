import { inningsTeamName, matchLabel } from '@/lib/cricket/match-label'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServerDb } from '@/lib/supabase/server'
import { getAllMatchBalls, getMatch, getScorecard as loadScorecard, type BallPublic } from '@/lib/db/cricket'
import { getClubSettings } from '@/lib/db/club'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { getMatchReportArticle } from '@/lib/db/content'
import { getSession } from '@/lib/db/session'
import { sanitizeArticleHtml } from '@/lib/content/sanitize'
import { computeInningsState, deriveResultText } from '@/lib/cricket/engine'
import type { BallEvent } from '@/lib/cricket/types'
import MatchScores from '@/components/MatchScores'
import MatchShare from '@/components/share/MatchShare'
import MatchPhotosLink from '@/components/gallery/MatchPhotosLink'
import Badge from '@/components/ui/Badge'
import Tabs from '@/components/ui/Tabs'
import { matchOutcome } from '@/lib/matches-list'
import ResultSummary from './ResultSummary'

function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

// ── Helpers ───────────────────────────────────────────────────────────────────

import { computePartnerships, partnershipName, type Partnership } from '@/lib/cricket/partnerships'
import { detectHatTricks } from '@/lib/cricket/milestones'

async function getResultData(matchId: string, ourName: string) {
  const db = await createServerDb()
  const [match, card, article] = await Promise.all([
    getMatch(db, matchId),
    loadScorecard(db, matchId),
    moduleOn(await getEnabledModules(), 'media') ? getMatchReportArticle(db, matchId) : null,
  ])

  // match_players.id → public display name (opposition names / registered names via public_match_players)
  const playerNameMap = new Map<string, string>(card.players.map(p => [p.id as string, (p.display_name ?? 'Unknown') as string]))

  // Registered club players (player_id set) may be shown as "A Griesel"; opposition names are shown as typed.
  const clubPlayerNames = new Set<string>(
    card.players.filter(p => p.player_id != null).map(p => (p.display_name ?? '') as string),
  )

  const inningsWithState = []
  for (const inn of card.innings) {
    const balls = await getAllMatchBalls(db, matchId, inn.id)
    const typedBalls = balls as unknown as BallEvent[]
    const state = computeInningsState(typedBalls, playerNameMap)
    const partnerships = computePartnerships(typedBalls, playerNameMap)
    const hatTrickBowlers = detectHatTricks(typedBalls)
    inningsWithState.push({
      inn, state, partnerships, hatTrickBowlers,
      batting: card.batting.filter(b => b.innings_id === inn.id),
      bowling: card.bowling.filter(b => b.innings_id === inn.id),
    })
  }

  // Derive result text from innings data if not already stored (covers historical matches)
  let resultText = match.result_text ?? null
  if (!resultText && match.status === 'completed' && inningsWithState.length === 2) {
    const s1 = inningsWithState[0].state
    const s2 = inningsWithState[1].state
    const inn2Side = inningsWithState[1].inn.batting_side
    resultText = deriveResultText(s1.totalRuns, s2.totalRuns, s2.wickets, inn2Side === match.our_team_side, ourName)
  }

  return { match: { ...match, result_text: resultText }, inningsWithState, playerNameMap, clubPlayerNames, article }
}

export type ResultTab = 'summary' | 'scorecard' | 'analysis'

/**
 * A finished match (redesign §5.3): the header, then Summary · Scorecard · Analysis (with analytics). Only the chosen
 * panel is built; `analysis` is that panel, rendered by the page when the tab is chosen.
 */
export default async function ResultView({ id, tab, analysisOn, analysis }: { id: string; tab: ResultTab; analysisOn: boolean; analysis: React.ReactNode }) {
  const enabled = await getEnabledModules()
  const db = await createServerDb()
  const settingsP = getClubSettings(db)
  const ourName = settingsP.then(st => st.short_name, () => 'Our team')
  const [settings, session, result] = await Promise.allSettled([settingsP, getSession(db), ourName.then(n => getResultData(id, n))])
  if (result.status === 'rejected') notFound()
  const clubShortName = settings.status === 'fulfilled' ? settings.value.short_name : 'CC'
  const canEdit = session.status === 'fulfilled' && session.value.capabilities.includes('admin')

  const { match, inningsWithState: scored, playerNameMap, clubPlayerNames, article } = result.value
  const outcome = matchOutcome(match)
  // The scorecard belongs to scoring; without it a scored match shows its totals.
  const inningsWithState = moduleOn(enabled, 'scoring') ? scored : []
  const total = (ours: boolean) => scored.filter(({ inn }) => (inn.batting_side === match.our_team_side) === ours)
    .map(({ inn, state }) => `${state.totalRuns + (inn.bonus_runs ?? 0)}/${state.wickets} (${state.oversDisplay})`).join(' & ') || null

  return (
    <>
      <style>{`
        .result-page { padding-top: var(--nav-h); min-height: 100vh; padding-bottom: 80px; }

        /* Hero */
        .result-hero {
          background: linear-gradient(180deg, rgb(var(--c-bg-deep)) 0%, rgb(var(--c-bg)) 100%);
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.15);
          padding: 36px 0;
          margin-bottom: 36px;
          position: relative;
          overflow: hidden;
        }
        .result-hero::before {
          content: '';
          position: absolute;
          top: -80px; right: -80px;
          width: 400px; height: 400px;
          background: radial-gradient(circle, rgba(37,99,235,0.1) 0%, transparent 65%);
          pointer-events: none;
        }
        .result-breadcrumb {
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 600;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
          margin-bottom: 14px;
          display: flex; align-items: center; gap: 8px;
        }
        .result-breadcrumb a { color: rgb(var(--c-blue-bright)); text-decoration: none; transition: color 0.15s; }
        .result-breadcrumb a:hover { color: rgb(var(--c-ink-soft)); }
        .result-breadcrumb-sep { opacity: 0.4; }

        .result-title {
          font-family: 'Syne', sans-serif;
          font-size: clamp(24px, 4vw, 42px);
          font-weight: 800;
          color: rgb(var(--c-ink-strong));
          letter-spacing: -0.02em;
          margin-bottom: 12px;
          display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
        }
        .result-title-vs {
          font-family: 'Outfit', sans-serif;
          font-size: 14px; font-weight: 600;
          color: rgb(var(--c-sky));
          padding: 3px 10px; border-radius: 5px;
          background: rgb(var(--c-sky) / 0.1);
          border: 1px solid rgb(var(--c-sky) / 0.2);
        }

        .result-meta {
          font-family: 'Outfit', sans-serif;
          font-size: 13px;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
          display: flex; gap: 20px; flex-wrap: wrap; align-items: center;
          margin-bottom: 12px;
        }
        .result-outcome {
          font-family: 'Syne', sans-serif;
          font-size: 16px; font-weight: 700;
          color: rgb(var(--c-sky));
          padding: 5px 14px; border-radius: 7px;
          background: rgb(var(--c-sky) / 0.08);
          border: 1px solid rgb(var(--c-sky) / 0.2);
          display: inline-flex;
        }

        /* Innings blocks */
        .innings-blocks { display: flex; flex-direction: column; gap: 24px; }

        .innings-block {
          background: rgb(var(--c-card) / 0.7);
          border: 1px solid rgb(var(--c-blue-mid) / 0.14);
          border-radius: 14px;
          overflow: hidden;
          position: relative;
        }
        .innings-block::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.35), transparent);
        }

        /* Collapsible innings */
        .innings-details { display: contents; }
        .innings-details summary { list-style: none; cursor: pointer; }
        .innings-details summary::-webkit-details-marker { display: none; }

        .innings-header {
          background: rgb(var(--c-surface) / 0.6);
          padding: 18px 22px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
          display: flex; align-items: center; justify-content: space-between;
          gap: 16px; flex-wrap: wrap;
        }
        .innings-details:not([open]) .innings-header { border-bottom: none; }
        .innings-collapse-icon {
          font-size: 11px; color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          margin-left: 8px; transition: transform 0.2s;
          display: inline-block;
        }
        .innings-details[open] .innings-collapse-icon { transform: rotate(180deg); }
        .innings-number {
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.2em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
          margin-bottom: 4px;
        }
        .innings-team {
          font-family: 'Syne', sans-serif;
          font-size: 20px; font-weight: 800;
          color: rgb(var(--c-ink)); letter-spacing: -0.02em;
        }
        .innings-total {
          font-family: 'Syne', sans-serif;
          font-size: 40px; font-weight: 800;
          color: rgb(var(--c-blue-bright));
          letter-spacing: -0.02em;
          text-align: right; line-height: 1;
        }
        .innings-total-wkts {
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
          font-size: 28px;
        }
        .innings-rr {
          font-family: 'Outfit', sans-serif;
          font-size: 11px; color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k)));
          text-align: right; margin-top: 6px;
        }

        /* Scorecard sections */
        .sc-section { padding: 0; }
        .sc-section-title {
          padding: 10px 22px;
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.18em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
          background: rgb(var(--c-surface) / 0.4);
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.08);
        }

        .sc-table { width: 100%; border-collapse: collapse; font-size: 13px; }
        .sc-table th {
          font-family: 'Outfit', sans-serif;
          font-size: 9px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          text-align: right; padding: 8px 16px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.08);
          white-space: nowrap;
        }
        .sc-table th:first-child { text-align: left; }
        .sc-table td {
          padding: 10px 16px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.05);
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
          text-align: right; vertical-align: top;
          font-family: 'Outfit', sans-serif;
        }
        .sc-table td:first-child { text-align: left; color: rgb(var(--c-ink)); }
        .sc-table tbody tr:last-child td { border-bottom: none; }
        .sc-table tbody tr:hover { background: rgba(37,99,235,0.04); }

        .player-name { font-family: 'Syne', sans-serif; font-weight: 700; color: rgb(var(--c-ink)); font-size: 13px; letter-spacing: -0.01em; }
        .how-out { font-family: 'Outfit', sans-serif; font-size: 10px; color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); margin-top: 2px; }
        .big-num { font-family: 'Syne', sans-serif; font-size: 16px; font-weight: 800; color: rgb(var(--c-blue-bright)); }
        .wickets-num { color: rgb(var(--c-red-soft)); }

        .extras-row {
          padding: 10px 16px;
          border-top: 1px solid rgb(var(--c-blue-mid) / 0.08);
          display: flex; justify-content: space-between;
          font-family: 'Outfit', sans-serif; font-size: 12px;
          background: rgb(var(--c-surface) / 0.3);
        }
        .extras-label { color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k))); }
        .extras-value { color: rgb(var(--c-ink-soft)); font-weight: 600; }

        .fow-row {
          padding: 12px 16px;
          border-top: 1px solid rgb(var(--c-blue-mid) / 0.08);
          font-family: 'Outfit', sans-serif; font-size: 12px;
          color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k)));
          line-height: 1.9;
          background: rgb(var(--c-surface) / 0.2);
        }
        .fow-label {
          font-family: 'Outfit', sans-serif;
          font-size: 9px; font-weight: 700;
          letter-spacing: 0.18em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          margin-bottom: 6px;
        }

        /* Scrollable table wrapper */
        .sc-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }

        @media (max-width: 768px) {
          .innings-header { padding: 14px 16px; }
          .innings-team { font-size: 17px; }
          .innings-total { font-size: 32px; }
          .innings-total-wkts { font-size: 22px; }
          .sc-table { font-size: 12px; }
          .sc-table th { padding: 7px 10px; font-size: 8px; }
          .sc-table td { padding: 9px 10px; }
          .big-num { font-size: 14px; }
          .sc-section-title { padding: 8px 16px; }
          .result-hero { padding: 28px 0; margin-bottom: 24px; }
          .fow-row { padding: 10px 12px; font-size: 11px; }
          .extras-row { padding: 8px 12px; }
        }
        @media (max-width: 480px) {
          .innings-total { font-size: 28px; }
          .sc-table { font-size: 11px; }
          .sc-table th { font-size: 8px; padding: 6px 8px; }
          .sc-table td { padding: 8px 8px; }
          .player-name { font-size: 12px; }
          .result-meta { gap: 10px; font-size: 12px; }
        }

        /* Milestones */
        .milestone {
          display: inline-block;
          font-size: 9px; font-weight: 800; letter-spacing: 0.05em;
          padding: 1px 5px; border-radius: 4px; margin-left: 5px;
          vertical-align: middle; line-height: 1.6;
        }
        .milestone-100 { background: rgb(var(--c-amber) / 0.2); color: rgb(var(--c-amber)); border: 1px solid rgb(var(--c-amber) / 0.35); }
        .milestone-50  { background: rgb(var(--c-slate) / 0.15); color: rgb(var(--c-slate)); border: 1px solid rgb(var(--c-slate) / 0.25); }
        .milestone-5w  { background: rgb(var(--c-red) / 0.15); color: rgb(var(--c-red-soft)); border: 1px solid rgb(var(--c-red) / 0.25); }
        .milestone-ht  { background: rgb(var(--c-purple) / 0.15); color: rgb(var(--c-purple-soft)); border: 1px solid rgb(var(--c-purple) / 0.25); }

        /* Partnerships */
        .ps-row {
          padding: 10px 16px;
          border-top: 1px solid rgb(var(--c-blue-mid) / 0.08);
          font-family: 'Outfit', sans-serif; font-size: 12px;
          background: rgb(var(--c-surface) / 0.2);
        }
        .ps-label {
          font-size: 9px; font-weight: 700;
          letter-spacing: 0.18em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          margin-bottom: 8px;
        }
        .ps-grid {
          display: flex; flex-wrap: wrap; gap: 6px;
        }
        .ps-chip {
          display: inline-flex; flex-direction: column;
          padding: 5px 10px; border-radius: 7px; min-width: 60px;
          background: rgba(37,99,235,0.06); border: 1px solid rgb(var(--c-blue-mid) / 0.12);
          text-align: center;
        }
        .ps-chip-runs { font-family: 'Syne', sans-serif; font-size: 16px; font-weight: 800; color: rgb(var(--c-blue-bright)); line-height: 1.2; }
        .ps-chip-balls { font-size: 10px; color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); }
        .ps-chip-names { font-size: 10px; color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k))); margin-top: 1px; }
        .ps-chip-unbroken { border-color: rgb(var(--c-green) / 0.2); background: rgb(var(--c-green) / 0.05); }
        .ps-chip-unbroken .ps-chip-runs { color: rgb(var(--c-green-soft)); }

        /* Match report article */
        .match-report {
          margin-top: 36px;
          background: rgb(var(--c-card) / 0.7);
          border: 1px solid rgb(var(--c-blue-mid) / 0.14);
          border-radius: 14px;
          overflow: hidden;
          position: relative;
        }
        .match-report::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-sky) / 0.35), transparent);
        }
        .match-report-header {
          background: rgb(var(--c-surface) / 0.6);
          padding: 18px 24px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
          display: flex; align-items: center; justify-content: space-between;
          gap: 12px; flex-wrap: wrap;
        }
        .match-report-label {
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.2em; text-transform: uppercase;
          color: rgb(var(--c-sky) / 0.5);
          margin-bottom: 4px;
        }
        .match-report-title {
          font-family: 'Syne', sans-serif;
          font-size: 18px; font-weight: 800;
          color: rgb(var(--c-ink)); letter-spacing: -0.02em;
        }
        .match-report-body {
          padding: 24px;
          font-family: 'Outfit', sans-serif;
          font-size: 15px; line-height: 1.8;
          color: rgb(var(--c-ink-soft) / calc(0.75 * var(--ink-k)));
        }
        .match-report-body p { margin: 0 0 1.2em 0; }
        .match-report-body p:last-child { margin-bottom: 0; }
        .match-report-body strong { color: rgb(var(--c-ink)); font-weight: 700; }
        .match-report-edit-link {
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 600;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
          text-decoration: none; padding: 4px 10px;
          border-radius: 5px; border: 1px solid rgb(var(--c-blue-mid) / 0.15);
          background: rgb(var(--c-surface) / 0.4);
          transition: all 0.15s; white-space: nowrap;
        }
        .match-report-edit-link:hover { color: rgb(var(--c-blue-bright)); border-color: rgb(var(--c-blue-mid) / 0.35); }
        @media (max-width: 768px) {
          .match-report-header { padding: 14px 16px; }
          .match-report-body { padding: 16px; font-size: 14px; }
          .match-report-title { font-size: 16px; }
          .match-report { margin-top: 24px; }
        }
      `}</style>

      <div className="result-page">
        <div className="result-hero">
          <div className="container">
            <div className="result-breadcrumb">
              <Link href="/matches?view=results">Matches</Link>
            </div>
            <h1 className="result-title">
              {match.our_team_side === 'home' ? clubShortName : match.opponent?.canonical_name}
              {' '}<span className="result-title-vs">v</span>{' '}
              {match.our_team_side === 'home' ? match.opponent?.canonical_name : clubShortName}
            </h1>
            <div className="result-meta">
              <span>📅 {formatDate(match.match_date)}</span>
              {match.ground?.name && <span>📍 {match.ground.name}</span>}
              <span>🏆 {matchLabel(match)}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
              {outcome && <Badge tone={outcome.tone}>{outcome.word}</Badge>}
              {match.result_text && <div className="result-outcome">{match.result_text}</div>}
            </div>
            <MatchShare match={match} />
            <MatchPhotosLink matchId={match.id} />
          </div>
        </div>

        <div className="container">
          {inningsWithState.length > 0 && (
            <Tabs label="Match" tabs={[{ id: 'summary', label: 'Summary' }, { id: 'scorecard', label: 'Scorecard' }, ...(analysisOn ? [{ id: 'analysis', label: 'Analysis' }] : [])]}>
              {tab === 'summary' ? (
                <ResultSummary match={match} innings={inningsWithState} clubShortName={clubShortName} clubPlayerNames={clubPlayerNames} />
              ) : tab === 'analysis' && analysisOn ? analysis : null}
            </Tabs>
          )}

          {inningsWithState.length === 0 ? (
            match.status === 'completed' || match.status === 'abandoned' ? (
              <MatchScores ourName={clubShortName} theirName={match.opponent?.canonical_name ?? 'Opposition'} ours={match.our_score ?? total(true)} theirs={match.their_score ?? total(false)} />
            ) : (
              <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted)' }}>
                {moduleOn(enabled, 'scoring') ? 'Scoring has not started yet.' : 'The result will appear here after the match.'}
              </div>
            )
          ) : tab !== 'scorecard' ? null : (
            <div className="innings-blocks">
              {inningsWithState.map(({ inn, state, partnerships, hatTrickBowlers, batting, bowling }) => (
                <div key={inn.id} className="innings-block">
                  <details className="innings-details" open>
                  <summary>
                  <div className="innings-header">
                    <div>
                      <div className="innings-number">Innings {inn.innings_number}</div>
                      <div className="innings-team">
                        {inningsTeamName(inn.batting_side, match, clubShortName)}
                        <span className="innings-collapse-icon">▼</span>
                      </div>
                    </div>
                    <div>
                      <div className="innings-total">
                        {state.totalRuns + (inn.bonus_runs ?? 0)}<span className="innings-total-wkts">/{state.wickets}</span>
                      </div>
                      <div className="innings-rr">
                        {state.oversDisplay} overs ·{' '}
                        RR {state.legalBalls > 0 ? (((state.totalRuns + (inn.bonus_runs ?? 0)) / state.legalBalls) * 6).toFixed(2) : '0.00'}
                      </div>
                    </div>
                  </div>
                  </summary>

                  {/* Batting */}
                  <div className="sc-section">
                    <div className="sc-section-title">Batting</div>
                    <div className="sc-scroll"><table className="sc-table">
                      <thead>
                        <tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr>
                      </thead>
                      <tbody>
                        {batting.map((b) => (
                          <tr key={b.match_player_id}>
                            <td>
                              <div className="player-name">{b.player_name}</div>
                              <div className="how-out">{b.dismissal_text ?? (b.not_out ? 'not out' : '')}</div>
                            </td>
                            <td>
                              <span className="big-num">{b.runs}</span>
                              {(b.runs ?? 0) >= 100 && <span className="milestone milestone-100">100</span>}
                              {(b.runs ?? 0) >= 50 && (b.runs ?? 0) < 100 && <span className="milestone milestone-50">50</span>}
                            </td>
                            <td>{b.balls_faced}</td>
                            <td>{b.fours}</td>
                            <td>{b.sixes}</td>
                            <td>{(b.balls_faced ?? 0) > 0 ? (((b.runs ?? 0) / (b.balls_faced ?? 1)) * 100).toFixed(0) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table></div>
                    <div className="extras-row">
                      <span className="extras-label">Extras</span>
                      <span className="extras-value">
                        {state.extras.total + (inn.bonus_runs ?? 0)}{' '}
                        (b {state.extras.bye}, lb {state.extras.leg_bye}, wd {state.extras.wide}, nb {state.extras.no_ball}
                        {(state.extras.penalty + (inn.bonus_runs ?? 0)) > 0 && `, pen ${state.extras.penalty + (inn.bonus_runs ?? 0)}`})
                      </span>
                    </div>
                    {state.fallOfWickets.length > 0 && (
                      <div className="fow-row">
                        <div className="fow-label">Fall of Wickets</div>
                        {state.fallOfWickets.map((f) => (
                          <span key={f.wicketNumber} style={{ marginRight: 12 }}>
                            {f.wicketNumber}/{f.runs} ({playerNameMap.get(f.matchPlayerId) ?? '?'}, {f.over} ov)
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Partnerships */}
                  {partnerships.length > 0 && (
                    <div className="ps-row">
                      <div className="ps-label">Partnerships</div>
                      <div className="ps-grid">
                        {partnerships.map((p: Partnership) => (
                          <div key={p.wicket} className={`ps-chip${p.wicket === 0 ? ' ps-chip-unbroken' : ''}`}>
                            <span className="ps-chip-runs">{p.runs}</span>
                            <span className="ps-chip-balls">({p.balls}b)</span>
                            <span className="ps-chip-names">{partnershipName(p.batter1, clubPlayerNames.has(p.batter1))} &amp; {partnershipName(p.batter2, clubPlayerNames.has(p.batter2))}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Bowling */}
                  <div className="sc-section" style={{ borderTop: '1px solid var(--border)' }}>
                    <div className="sc-section-title">Bowling</div>
                    <div className="sc-scroll"><table className="sc-table">
                      <thead>
                        <tr><th>Bowler</th><th>O</th><th>R</th><th>W</th><th>Wd</th><th>NB</th><th>Econ</th></tr>
                      </thead>
                      <tbody>
                        {bowling.map((b) => (
                          <tr key={b.match_player_id}>
                            <td>
                              <div className="player-name">{b.player_name}</div>
                              {b.match_player_id && hatTrickBowlers.has(b.match_player_id) && <span className="milestone milestone-ht">HT</span>}
                            </td>
                            <td>{Math.floor((b.legal_balls ?? 0) / 6)}.{(b.legal_balls ?? 0) % 6}</td>
                            <td>{b.runs_conceded}</td>
                            <td>
                              <span className="big-num wickets-num">{b.wickets}</span>
                              {(b.wickets ?? 0) >= 5 && <span className="milestone milestone-5w">5W</span>}
                            </td>
                            <td>{b.wides}</td>
                            <td>{b.no_balls}</td>
                            <td>{b.economy ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table></div>
                  </div>
                  </details>
                </div>
              ))}
            </div>
          )}

          {/* Match report article */}
          {article && (tab === 'summary' || inningsWithState.length === 0) && (
            <div className="match-report">
              <div className="match-report-header">
                <div>
                  <div className="match-report-label">Match Report</div>
                  <div className="match-report-title">{article.title}</div>
                </div>
                {canEdit && (
                  <Link href={`/admin/news/${article.id}`} className="match-report-edit-link">
                    Edit →
                  </Link>
                )}
              </div>
              <div
                className="match-report-body"
                dangerouslySetInnerHTML={{ __html: sanitizeArticleHtml(article.content_html) }}
              />
            </div>
          )}
        </div>
      </div>
    </>
  )
}
