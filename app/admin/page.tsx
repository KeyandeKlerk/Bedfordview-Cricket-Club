import Link from 'next/link'
import { createServerDb } from '@/lib/supabase/server'
import { getSession } from '@/lib/db/session'
import { navSectionsFor } from '@/lib/auth/sections'

export const dynamic = 'force-dynamic'

export default async function AdminHome() {
  const session = await getSession(await createServerDb())
  const sections = navSectionsFor(session.capabilities)
  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <div className="page-hero"><div className="container"><div className="section-label">Admin</div><h1>Admin</h1></div></div>
      <div className="container" style={{ paddingTop: 32, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))' }}>
        {sections.map((s) => (
          <Link key={s.key} href={s.href} className="btn btn-ghost" style={{ justifyContent: 'center' }}>{s.label}</Link>
        ))}
      </div>
    </div>
  )
}
