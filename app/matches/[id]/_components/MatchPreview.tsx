import type { MatchWithRefs } from '@/lib/db/cricket'
import { competitionLabel, matchLabel } from '@/lib/cricket/match-label'
import { sideNames } from '@/lib/match-header'
import { whenText } from '@/lib/matches-list'
import Badge from '@/components/ui/Badge'
import Card from '@/components/ui/Card'
import MatchHeader from '@/components/match/MatchHeader'
import FixtureActions from '@/components/share/FixtureActions'
import AnnouncedXi from '@/components/share/AnnouncedXi'
import RefreshOnStart from './RefreshOnStart'
import s from './match-page.module.css'

/** An upcoming (or cancelled) match: the header, then Preview: when, where, format and the announced team (§5.3). */
export default function MatchPreview({ match, clubShortName, timezone }: { match: MatchWithRefs; clubShortName: string; timezone?: string }) {
  const names = sideNames(match, clubShortName)
  const cancelled = match.status === 'cancelled'
  const format = match.match_format === 't20' ? 'T20' : `${match.overs_per_innings} overs a side`
  return (
    <div className="container">
      <MatchHeader titleTestId="match-title"
        kicker={[whenText(match.match_date, timezone), matchLabel(match), match.ground?.name].filter(Boolean).join(' · ')}
        home={{ name: names.home, score: null }} away={{ name: names.away, score: null }}
        status={<Badge tone={cancelled ? 'bad' : 'info'}>{cancelled ? 'Cancelled' : 'Upcoming'}</Badge>}
        actions={cancelled ? null : <FixtureActions match={match} />} />
      {!cancelled && <RefreshOnStart matchId={match.id} />}
      <section aria-labelledby="preview-h" className={s.preview}>
        <h2 id="preview-h" className={s.previewHeading}>Preview</h2>
        <Card>
          <dl className={s.facts}>
            <div><dt>When</dt><dd>{whenText(match.match_date, timezone)}</dd></div>
            {match.ground && <div><dt>Where</dt><dd>{match.ground.name}{match.ground.location ? `, ${match.ground.location}` : ''}</dd></div>}
            <div><dt>Format</dt><dd>{format}</dd></div>
            <div><dt>Team</dt><dd>{match.team.name}</dd></div>
            <div><dt>Competition</dt><dd>{competitionLabel(match)}</dd></div>
          </dl>
        </Card>
        {!cancelled && <div className={s.xi}><AnnouncedXi match={match} /></div>}
      </section>
    </div>
  )
}
