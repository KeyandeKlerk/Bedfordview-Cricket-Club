'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useModules } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { getMySafeguarding, type MySafeguarding } from '@/lib/db/safeguarding'
import { checkLabel, isClear } from '@/lib/safeguarding'

/**
 * Shown to a coach acting on junior matters when the club requires safeguarding checks
 * (club_settings.require_safeguarding_for_junior_coaching) and their own record is not clear. A warning only: the
 * database does not block selection, so a club is never locked out of fielding a team.
 */
export default function SafeguardingWarning({ context }: { context: string }) {
  const [mine, setMine] = useState<MySafeguarding | null>(null)
  const juniorsOn = moduleOn(useModules(), 'juniors')
  useEffect(() => {
    if (!juniorsOn) return
    getMySafeguarding(createBrowserDb()).then(setMine).catch(() => setMine(null))
  }, [juniorsOn])
  if (!juniorsOn || !mine || !mine.require_for_junior_coaching || isClear(mine.status)) return null
  const problems = [
    ...mine.missing.map((t) => `${checkLabel(t)}: not on record`),
    ...mine.checks.filter((c) => c.status === 'expired').map((c) => `${checkLabel(c.check_type)}: expired`),
  ]
  return (
    <div role="alert" data-testid="safeguarding-warning" style={{ border: '1px solid rgb(var(--c-red) / 0.4)', background: 'rgb(var(--c-red) / 0.1)', borderRadius: 8, padding: '12px 16px', marginBottom: 16, fontSize: 14 }}>
      <strong>Safeguarding checks are not up to date.</strong> They are required before {context}.
      {problems.length > 0 && <ul style={{ margin: '6px 0 0 18px' }}>{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      <div style={{ marginTop: 6 }}><Link href="/dashboard/safeguarding" style={{ color: 'var(--accent-text)' }}>See your checks</Link></div>
    </div>
  )
}
