import Link from 'next/link'
import { createServerDb } from '@/lib/supabase/server'
import { getSession } from '@/lib/db/session'
import { loadNavSections } from '@/lib/auth/nav-sections'
import { getSetupCheckData } from '@/lib/db/setup'
import { getSetupSteps } from '@/lib/onboarding'
import { getWords } from '@/lib/wording-server'

export const dynamic = 'force-dynamic'

export default async function AdminHome() {
  const w = await getWords()
  const db = await createServerDb()
  const session = await getSession(db)
  const sections = await loadNavSections(db, session.capabilities)
  // New clubs: point admins at the checklist until every step is done (P3-6).
  const isAdmin = session.capabilities.includes('admin')
  const steps = isAdmin ? getSetupSteps(await getSetupCheckData(db, { admin: true }).catch(() => null) ?? { playerCount: 11, seasonCount: 1, teamCount: 1, competitionCount: 1, opponentCount: 1, matchCount: 1, windowCount: 1 }) : []
  const remaining = steps.filter(s => !s.done).length
  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <div className="page-hero"><div className="container"><div className="section-label">Admin</div><h1>Admin</h1></div></div>
      {remaining > 0 && (
        <div className="container" style={{ paddingTop: 24 }}>
          <Link href="/admin/setup" data-testid="setup-banner" className="card" style={{ display: 'block', padding: '14px 18px', textDecoration: 'none' }}>
            <strong style={{ color: 'var(--text)' }}>Finish setting up your {w.org}</strong>
            <span style={{ color: 'var(--muted)', marginLeft: 8, fontSize: 14 }}>{steps.length - remaining} of {steps.length} done →</span>
          </Link>
        </div>
      )}
      {sections.length === 0 && (
        <p className="container" style={{ paddingTop: 32, color: 'var(--muted)' }}>Nothing to manage here at the moment.</p>
      )}
      <div className="container" style={{ paddingTop: 32, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))' }}>
        {sections.map((s) => (
          <Link key={s.key} href={s.href} className="btn btn-ghost" style={{ justifyContent: 'center' }}>{s.label}</Link>
        ))}
      </div>
    </div>
  )
}
