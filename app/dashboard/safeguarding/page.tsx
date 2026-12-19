'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { toDbError } from '@/lib/db/errors'
import { getMySafeguarding, type MySafeguarding } from '@/lib/db/safeguarding'
import { checkLabel } from '@/lib/safeguarding'
import StatusBadge from '@/components/safeguarding/StatusBadge'

const fmt = (d: string | null) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No expiry')

/** A coach's (or any member's) own safeguarding standing: read-only; an admin records the checks. */
export default function MySafeguardingPage() {
  const [mine, setMine] = useState<MySafeguarding | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    getMySafeguarding(createBrowserDb()).then(setMine).catch((e) => setError(toDbError(e).message))
  }, [])
  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <div className="page-hero"><div className="container">
        <div className="section-label">Dashboard</div>
        <h1>My safeguarding checks</h1>
      </div></div>
      <div className="container" style={{ paddingTop: 32, maxWidth: 760 }}>
        <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 0 }}>
          People who coach or work with juniors need up-to-date checks. An admin records them; give your certificates to an admin when you renew.
        </p>
        {error && <p role="alert" style={{ color: 'var(--red)' }}>{error}</p>}
        {!mine && !error && <p>Loading…</p>}
        {mine && (
          <div className="card" style={{ padding: 20 }}>
            <p style={{ marginTop: 0 }}>Overall: <StatusBadge status={mine.status} /></p>
            <table className="table" data-testid="my-checks">
              <thead><tr><th>Check</th><th>Reference</th><th>Issued</th><th>Expires</th><th>Status</th></tr></thead>
              <tbody>
                {mine.checks.map((c) => (
                  <tr key={c.id}><td>{checkLabel(c.check_type)}</td><td>{c.reference ?? '—'}</td><td>{fmt(c.issued_on)}</td><td>{fmt(c.expires_on)}</td><td><StatusBadge status={c.status} /></td></tr>
                ))}
                {mine.missing.map((t) => (
                  <tr key={t}><td>{checkLabel(t)}</td><td>—</td><td>—</td><td>—</td><td><StatusBadge status="missing" /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p style={{ marginTop: 20 }}><Link href="/dashboard" style={{ color: 'var(--accent-text)' }}>← Dashboard</Link></p>
      </div>
    </div>
  )
}
