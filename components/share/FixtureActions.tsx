'use client'
import { competitionLabel } from '@/lib/cricket/match-label'
import { useClub } from '@/components/layout/SessionProvider'
import { calendarPath, googleCalendarUrl, type CalendarMatch } from '@/lib/calendar/events'
import { fixtureShareText } from '@/lib/share/text'
import ShareLinks from './ShareLinks'
import ShareStyles from './ShareStyles'
import { useOrigin } from './useOrigin'

/** Add to calendar (.ics download, Google Calendar) and share (WhatsApp / device / copy) for one upcoming fixture. */
export default function FixtureActions({ match }: { match: CalendarMatch }) {
  const club = useClub()
  const origin = useOrigin()
  const ctx = { clubShortName: club.shortName, siteOrigin: origin, timezone: club.timezone }
  const text = fixtureShareText({
    id: match.id, match_date: match.match_date, opponent: match.opponent?.canonical_name ?? 'TBC',
    ground: match.ground?.name, competition: competitionLabel(match),
  }, ctx)
  return (
    <details className="shr-menu" data-testid="fixture-actions">
      <ShareStyles />
      <summary>Add to calendar / share</summary>
      <div className="shr-panel">
        <div>
          <div className="shr-group-label">Add to calendar</div>
          <div className="shr-row">
            <a className="shr-btn" href={calendarPath({ matchId: match.id })} download>Download .ics</a>
            <a className="shr-btn" href={googleCalendarUrl(match, ctx)} target="_blank" rel="noopener noreferrer">Google Calendar</a>
          </div>
        </div>
        <div>
          <div className="shr-group-label">Share</div>
          <ShareLinks text={text} title={`${club.shortName} vs ${match.opponent?.canonical_name ?? 'TBC'}`} label="WhatsApp" />
        </div>
      </div>
    </details>
  )
}
