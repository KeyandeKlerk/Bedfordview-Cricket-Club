import type { Metadata } from 'next'
import Link from 'next/link'
import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings, listPublicTeams } from '@/lib/db/club'
import { getWords } from '@/lib/wording-server'

export const metadata: Metadata = { title: 'Teams' }

export default async function TeamsPage() {
  const w = await getWords()
  const db = await createServerDb()
  const [teams, settings] = await Promise.all([listPublicTeams(db), getClubSettings(db).catch(() => null)])
  const active = teams.filter((t) => t.is_active)
  const groups = [['Senior', active.filter((t) => t.category !== 'junior')], ['Junior', active.filter((t) => t.category === 'junior')]] as const

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <div className="page-hero"><div className="container"><div className="section-label">The {w.Org}</div><h1>Teams</h1>
        <p style={{ marginTop: 12, fontSize: 15 }}>The sides {settings?.name ?? `the ${w.org}`} puts out.</p></div></div>
      <div className="container" style={{ paddingTop: 32 }}>
        {active.length === 0 && <p style={{ color: 'var(--muted)' }}>No teams to show yet.</p>}
        {groups.filter(([, list]) => list.length > 0).map(([label, list]) => (
          <section key={label} aria-label={`${label} teams`} style={{ marginBottom: 32 }}>
            <h2 style={{ fontSize: 18, marginBottom: 12 }}>{label}</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
              {list.map((t) => (
                <Link key={t.id} href={`/teams/${t.id}`} className="card" style={{ padding: 18, textDecoration: 'none', fontWeight: 700, color: 'var(--text)', overflowWrap: 'anywhere' }}>{t.name}</Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
