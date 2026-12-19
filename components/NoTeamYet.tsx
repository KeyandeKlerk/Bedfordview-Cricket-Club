'use client'
import { useSession } from '@/components/layout/SessionProvider'
import { hasNoTeam } from '@/lib/coach-teams'

/** Shown to a coach the club limits to their own teams, before an admin has given them one. */
export default function NoTeamYet() {
  if (!hasNoTeam(useSession())) return null
  return (
    <p role="note" data-testid="no-team-yet" style={{ background: 'rgb(var(--c-amber) / 0.08)', border: '1px solid rgb(var(--c-amber) / 0.3)', borderRadius: 8, padding: '12px 16px', fontSize: 14, margin: '0 0 20px' }}>
      <strong>You don’t coach a team yet.</strong> Here, coaches work with their own teams only. Ask an admin to add you to yours, under Teams.
    </p>
  )
}
