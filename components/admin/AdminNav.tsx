'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export type NavItem = { key: string; label: string; href: string }

const SCORER_ROUTE = /\/admin\/matches\/[^/]+\/score/
const MFA_ROUTE = /^\/admin\/mfa(\/|$)/

/**
 * Capability-filtered admin section bar (the server decides what is passed in). The layout renders once and
 * persists across soft navigations, so everything path-dependent (active tab, hidden on scorer/MFA screens)
 * is decided here from usePathname(), never from the request-time x-pathname header.
 */
export default function AdminNav({ sections, children }: { sections: NavItem[]; children: React.ReactNode }) {
  const pathname = usePathname()
  if (SCORER_ROUTE.test(pathname) || MFA_ROUTE.test(pathname)) return <>{children}</>
  return (
    <>
      <nav aria-label="Admin sections" style={{
        position: 'fixed', top: 'var(--nav-h)', left: 0, right: 0, zIndex: 90, height: 44,
        display: 'flex', alignItems: 'center', gap: 4, padding: '0 16px', overflowX: 'auto',
        background: 'var(--panel)', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap',
      }}>
        {sections.map((s) => {
          const active = pathname === s.href || pathname.startsWith(s.href + '/')
          return (
            <Link key={s.key} href={s.href} style={{
              padding: '6px 12px', borderRadius: 4, fontSize: 13, fontWeight: 600, textDecoration: 'none',
              color: active ? 'var(--text)' : 'var(--muted)',
              background: active ? 'var(--blue-dim)' : 'transparent',
            }}>{s.label}</Link>
          )
        })}
      </nav>
      <div style={{ paddingTop: 44 }}>{children}</div>
    </>
  )
}
