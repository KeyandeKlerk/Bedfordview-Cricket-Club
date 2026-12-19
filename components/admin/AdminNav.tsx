'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import Icon from '@/components/ui/Icon'
import { ADMIN_GROUPS, type AdminGroup } from '@/lib/auth/sections'
import s from './admin-nav.module.css'

export type NavItem = { key: string; label: string; href: string; group?: AdminGroup }

const SCORER_ROUTE = /\/admin\/matches\/[^/]+\/score/
const MFA_ROUTE = /^\/admin\/mfa(\/|$)/

/**
 * The admin menu (redesign §4.4): Today, then the sections this person may use, under Match day, People, Club and
 * Setup (a group with nothing in it is left out). Desktop: a 240px sidebar. Phone: an "Admin · {section}" bar with a
 * back arrow to Today and a button that opens the same grouped list. The server decides which sections are passed
 * in; everything path-dependent is decided here from usePathname(), since the layout persists across navigations.
 */
export default function AdminNav({ sections, children }: { sections: NavItem[]; children: React.ReactNode }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  useEffect(() => { setOpen(false) }, [pathname]) // eslint-disable-line react-hooks/set-state-in-effect -- close the phone menu after navigating
  if (SCORER_ROUTE.test(pathname) || MFA_ROUTE.test(pathname)) return <>{children}</>

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/')
  const onToday = pathname === '/admin'
  const current = onToday ? null : [...sections].sort((a, b) => b.href.length - a.href.length).find((x) => isActive(x.href)) ?? null
  const groups = ADMIN_GROUPS.map((g) => ({ ...g, items: sections.filter((x) => (x.group ?? 'setup') === g.key) })).filter((g) => g.items.length > 0)

  return (
    <div className={s.shell}>
      <div className={s.bar}>
        {!onToday && <Link href="/admin" className={s.back} aria-label="Back to Today"><Icon name="chevron-left" size={20} /></Link>}
        <span className={s.barTitle}>Admin{current ? ` · ${current.label}` : onToday ? ' · Today' : ''}</span>
        <button type="button" className={s.menuButton} aria-expanded={open} aria-controls="admin-sections" onClick={() => setOpen((o) => !o)}>
          <Icon name="menu" size={20} /> Sections
        </button>
      </div>
      <nav id="admin-sections" aria-label="Admin sections" className={`${s.side} ${open ? s.open : ''}`}>
        <Link href="/admin" className={`${s.link} ${onToday ? s.active : ''}`} aria-current={onToday ? 'page' : undefined}>
          <Icon name="home" size={18} /> Today
        </Link>
        {groups.map((g) => (
          <div key={g.key} className={s.group}>
            <h2 className={s.groupHeading}>{g.label}</h2>
            {g.items.map((x) => {
              const active = current?.key === x.key
              return <Link key={x.key} href={x.href} className={`${s.link} ${active ? s.active : ''}`} aria-current={active ? 'page' : undefined}>{x.label}</Link>
            })}
          </div>
        ))}
      </nav>
      <div className={s.content}>{children}</div>
    </div>
  )
}
