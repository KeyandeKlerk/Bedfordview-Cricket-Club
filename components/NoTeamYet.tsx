'use client'
import { useSession } from '@/components/layout/SessionProvider'
import { hasNoTeam } from '@/lib/coach-teams'

/** Shown to a coach the club limits to their own teams, before an admin has given them one. */
export default function NoTeamYet() {
  if (!hasNoTeam(useSession())) return null
  return (
    <p role="note" data-testid="no-team-yet" style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.3)', borderRadius: 8, padding: '12px 16px', fontSize: 14, margin: '0 0 20px' }}>
      <strong>You don’t coach a team yet.</strong> At this club, coaches work with their own teams only. Ask a club admin to add you to yours, under Teams.
    </p>
  )
}
