'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { clearOfflineScorerData } from '@/components/scorer/useOfflineShell'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useModules, useSession, useWords } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { publicLinks } from '@/lib/nav-links'
import MyClubMenu from '@/components/layout/MyClubMenu'
import NotificationBell from '@/components/layout/NotificationBell'
import ThemeToggle from './ThemeToggle'

export interface NavClub {
  name: string
  shortName: string
  logoUrl: string | null
}

interface NavProps {
  club: NavClub
}

export default function Nav({ club }: NavProps) {
  const w = useWords()
  const pathname = usePathname()
  const session = useSession()
  const modules = useModules()
  const navLinks = publicLinks(modules, w)
  // "Join the club" sells a membership, so it needs the memberships module (§4.1).
  const joinOn = moduleOn(modules, 'memberships')
  const joinLabel = `Join the ${w.org}`
  const user = session.userId ? { email: session.email } : null
  // Raw roles too: an admin who has not entered their MFA code yet has no capabilities, and /admin takes them to
  // the code screen. The database still refuses every admin action until then.
  const hasAnyCapability = session.capabilities.length > 0 || session.roles.length > 0
  // A role holder whose capabilities wait on their MFA code goes straight to the code screen: a client navigation
  // to /admin that the admin layout redirects to /admin/mfa can leave the router refetching the target (seen in
  // production builds), so the link never relies on that redirect.
  const adminHref = session.capabilities.length === 0 && session.roles.length > 0 ? '/admin/mfa' : '/admin'
  const displayName = session.email?.split('@')[0] ?? ''
  const firstName = displayName.split(/[\s._-]/)[0]
  const userInitials = displayName.slice(0, 2).toUpperCase()
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', handler)
    return () => window.removeEventListener('scroll', handler)
  }, [])

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [menuOpen])

  async function handleSignOut() {
    await clearOfflineScorerData()
    await createBrowserDb().auth.signOut()
    window.location.href = '/'
  }

  if (/\/admin\/matches\/[^/]+\/score/.test(pathname)) return null

  return (
    <>
      <style>{`
        .nav {
          position: fixed;
          top: 0; left: 0; right: 0;
          height: var(--nav-h);
          z-index: 100;
          transition: background 0.25s, border-color 0.25s, backdrop-filter 0.25s;
          border-bottom: 1px solid transparent;
        }
        .nav.scrolled {
          background: rgb(var(--c-bg) / 0.92);
          border-color: var(--border);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
        }
        .nav-inner {
          max-width: 1440px;
          margin: 0 auto;
          padding: 0 20px;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
        }

        /* Logo */
        .nav-logo {
          display: flex;
          align-items: center;
          gap: 10px;
          text-decoration: none;
          flex-shrink: 0;
        }
        .nav-logo-img {
          width: 36px; height: 36px;
          border-radius: 9px;
          object-fit: cover;
          box-shadow: 0 0 0 1px var(--border);
          flex-shrink: 0;
        }
        /* No crest uploaded: the short name in a tile of the club colour. */
        .nav-crest-text {
          width: 36px; height: 36px; border-radius: 9px; flex-shrink: 0;
          display: inline-flex; align-items: center; justify-content: center;
          background: var(--accent); color: #fff;
          font-family: 'Syne', sans-serif; font-weight: 800; font-size: 12px; letter-spacing: -0.02em;
          overflow: hidden;
        }
        .nav-crest-long { font-size: 8px; letter-spacing: -0.04em; }
        .nav-logo-text {
          font-family: 'Syne', sans-serif;
          font-weight: 700;
          font-size: 15px;
          letter-spacing: -0.01em;
          color: rgb(var(--c-ink));
          line-height: 1.15;
        }
        .nav-logo-text { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

        /* Nav links */
        .nav-links {
          display: flex;
          align-items: center;
          gap: 2px;
          list-style: none;
        }
        .nav-links a {
          font-family: 'Outfit', sans-serif;
          font-weight: 600;
          font-size: 13px;
          letter-spacing: 0.02em;
          color: rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k)));
          padding: 7px 10px;
          border-radius: 7px;
          transition: color 0.15s, background 0.15s;
          text-decoration: none;
          position: relative;
        }
        .nav-links a:hover {
          color: rgb(var(--c-ink));
          background: var(--blue-dim);
        }
        .nav-links a.active {
          color: rgb(var(--c-blue-bright));
          background: var(--blue-dim);
        }

        /* Dropdown */
        .nav-dropdown-wrap {
          position: relative;
        }
        .nav-dropdown-trigger {
          font-family: 'Outfit', sans-serif;
          font-weight: 600;
          font-size: 13px;
          letter-spacing: 0.02em;
          color: rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k)));
          padding: 7px 14px;
          border-radius: 7px;
          background: none;
          border: none;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 5px;
          transition: color 0.15s, background 0.15s;
        }
        .nav-dropdown-trigger:hover, .nav-dropdown-wrap:hover .nav-dropdown-trigger {
          color: rgb(var(--c-ink));
          background: var(--blue-dim);
        }
        .nav-dropdown-trigger.active {
          color: rgb(var(--c-blue-bright));
          background: var(--blue-dim);
        }
        .nav-dropdown-arrow {
          font-size: 9px;
          opacity: 0.5;
          transition: transform 0.15s;
        }
        .nav-dropdown-wrap:hover .nav-dropdown-arrow {
          transform: rotate(180deg);
        }
        .nav-dropdown-menu {
          position: absolute;
          top: calc(100% + 6px);
          left: 0;
          background: rgb(var(--c-bg-deep) / 0.97);
          border: 1px solid var(--border);
          border-radius: 10px;
          padding: 6px;
          min-width: 180px;
          box-shadow: 0 8px 32px rgba(0,0,0,0.4);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          opacity: 0;
          visibility: hidden;
          transform: translateY(-4px);
          transition: opacity 0.15s, transform 0.15s, visibility 0.15s;
          z-index: 200;
        }
        .nav-dropdown-wrap:hover .nav-dropdown-menu {
          opacity: 1;
          visibility: visible;
          transform: translateY(0);
        }
        .nav-dropdown-menu a {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 9px 12px;
          border-radius: 7px;
          font-family: 'Outfit', sans-serif;
          font-weight: 600;
          font-size: 13px;
          color: rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k)));
          text-decoration: none;
          transition: color 0.15s, background 0.15s;
          white-space: nowrap;
        }
        .nav-dropdown-menu a:hover {
          color: rgb(var(--c-ink));
          background: var(--blue-dim);
        }
        .nav-dropdown-menu a.active {
          color: rgb(var(--c-blue-bright));
          background: var(--blue-dim);
        }
        .dropdown-item-dot {
          width: 6px; height: 6px; border-radius: 50%;
          flex-shrink: 0;
        }
        .dropdown-item-dot.senior { background: var(--blue-mid); }
        .dropdown-item-dot.junior { background: rgb(var(--c-emerald)); }

        /* Right side */
        .nav-right {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-shrink: 0;
        }
        .nav-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 14px;
          border-radius: 7px;
          font-family: 'Outfit', sans-serif;
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.02em;
          text-decoration: none;
          cursor: pointer;
          border: none;
          transition: all 0.15s;
          white-space: nowrap;
        }
        .nav-btn-ghost {
          background: rgba(37,99,235,0.08);
          color: rgb(var(--c-ink-soft));
          border: 1px solid rgb(var(--c-blue-mid) / 0.18);
        }
        .nav-btn-ghost:hover {
          background: var(--blue-dim);
          border-color: rgb(var(--c-blue-bright) / 0.35);
        }
        .nav-btn-primary {
          background: var(--accent);
          color: #fff;
          box-shadow: 0 2px 10px var(--blue-glow);
        }
        .nav-btn-primary:hover {
          opacity: 0.9;
          box-shadow: 0 4px 14px var(--blue-glow);
        }

        .nav-end { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
        /* Hamburger */
        .nav-hamburger {
          display: none;
          flex-direction: column;
          gap: 5px;
          background: none;
          border: none;
          cursor: pointer;
          padding: 10px;
          border-radius: 8px;
          transition: background 0.15s;
          touch-action: manipulation;
          min-width: 44px;
          min-height: 44px;
          align-items: center;
          justify-content: center;
        }
        .nav-hamburger:hover { background: var(--blue-dim); }
        .nav-hamburger span {
          display: block;
          width: 22px; height: 2px;
          background: rgb(var(--c-ink-soft));
          border-radius: 1px;
          transition: all 0.2s;
        }

        /* Mobile menu */
        .mobile-menu {
          display: none;
          position: fixed;
          top: var(--nav-h);
          left: 0; right: 0;
          bottom: 0;
          background: rgb(var(--c-bg-deep) / 0.98);
          border-bottom: 1px solid var(--border);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          padding: 8px 20px 40px;
          flex-direction: column;
          gap: 0;
          z-index: 99;
          overflow-y: auto;
          -webkit-overflow-scrolling: touch;
        }
        .mobile-menu.open { display: flex; }
        .mobile-menu a, .mobile-menu button {
          font-family: 'Syne', sans-serif;
          font-weight: 700;
          font-size: 18px;
          letter-spacing: -0.01em;
          color: rgb(var(--c-ink));
          padding: 16px 8px;
          border-bottom: 1px solid var(--border);
          text-decoration: none;
          background: none;
          border-left: none;
          border-right: none;
          border-top: none;
          cursor: pointer;
          text-align: left;
          transition: color 0.15s;
          width: 100%;
          min-height: 56px;
          display: flex;
          align-items: center;
          touch-action: manipulation;
        }
        .mobile-menu a:last-child, .mobile-menu button:last-child { border-bottom: none; }
        .mobile-menu a:hover, .mobile-menu button:hover { color: rgb(var(--c-blue-bright)); }
        .mobile-menu-group { display: contents; }
        .mobile-menu-sub {
          padding: 10px 8px 10px 24px;
          border-bottom: 1px solid var(--border);
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .mobile-menu-sub a {
          font-size: 15px;
          padding: 10px 8px;
          border-bottom: none;
          min-height: unset;
          color: rgb(var(--c-ink-soft) / calc(0.7 * var(--ink-k)));
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .mobile-section-label {
          font-family: 'Outfit', sans-serif;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.2em;
          text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          padding: 12px 8px 4px;
        }

        @media (max-width: 1240px) {
          .nav-links, .nav-right { display: none; }
          .nav-hamburger { display: flex; }
          .nav-inner { padding: 0 16px; gap: 12px; }
        }
        @media (max-width: 480px) {
          .nav-logo-text { max-width: calc(100vw - 170px); font-size: 14px; }
        }


        .nav-theme {
          width: 36px; height: 36px; border-radius: 8px; border: 1px solid var(--border); flex-shrink: 0;
          display: inline-flex; align-items: center; justify-content: center;
          background: transparent; color: var(--muted); cursor: pointer;
        }
        .nav-theme:hover { color: var(--text); border-color: var(--border-bright); }

        /* User avatar circle */
        .nav-avatar {
          width: 28px; height: 28px; border-radius: 50%;
          background: var(--accent);
          display: inline-flex; align-items: center; justify-content: center;
          font-family: 'Syne', sans-serif; font-size: 11px; font-weight: 800;
          color: #fff; flex-shrink: 0;
        }


        /* Mobile: user identity row */
        .mobile-user-row {
          display: flex; align-items: center; gap: 12px;
          padding: 14px 8px; border-bottom: 1px solid var(--border);
        }
        .mobile-avatar {
          width: 36px; height: 36px; border-radius: 50%;
          background: var(--accent);
          display: flex; align-items: center; justify-content: center;
          font-family: 'Syne', sans-serif; font-size: 13px; font-weight: 800;
          color: #fff; flex-shrink: 0;
        }
        .mobile-user-name {
          font-family: 'Syne', sans-serif; font-size: 17px; font-weight: 700;
          color: rgb(var(--c-ink));
        }

        /* Backdrop overlay — only rendered in DOM when menuOpen=true */
        .mobile-overlay {
          position: fixed;
          inset: 0;
          z-index: 98;
          background: rgb(var(--c-scrim) / calc(0.5 * var(--scrim-k)));
        }

        /* Animated hamburger → X */
        .nav-hamburger.open span:nth-child(1) { transform: translateY(7px) rotate(45deg); }
        .nav-hamburger.open span:nth-child(2) { opacity: 0; transform: scaleX(0); }
        .nav-hamburger.open span:nth-child(3) { transform: translateY(-7px) rotate(-45deg); }
      `}</style>

      <nav className={`nav${user ? ' nav-signed-in' : ''}${scrolled ? ' scrolled' : ''}`}>
        <div className="nav-inner">
          <Link href="/" className="nav-logo">
            {club.logoUrl
              ? <Image src={club.logoUrl} alt="" width={36} height={36} className="nav-logo-img" priority />
              : <span className={`nav-crest-text${club.shortName.length > 3 ? ' nav-crest-long' : ''}`} aria-hidden="true">{club.shortName}</span>
            }
            <span className="nav-logo-text">{club.name}</span>
          </Link>

          <ul className="nav-links">
            {navLinks.map(l => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className={[
                    pathname.startsWith(l.href) ? 'active' : '',
                  ].filter(Boolean).join(' ')}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>

          <div className="nav-right">
            <ThemeToggle className="nav-theme" />
            {user ? (
              <MyClubMenu label={`My ${w.org}`} initials={userInitials} name={displayName}
                adminHref={hasAnyCapability ? adminHref : null} onSignOut={handleSignOut} />
            ) : (
              <>
                <Link href="/login" className="nav-btn nav-btn-ghost">Sign in</Link>
                {joinOn && <Link href="/club/membership" className="nav-btn nav-btn-primary">{joinLabel}</Link>}
              </>
            )}
          </div>

          {/* Bell and burger share one row, so they never overlap; the bell is keyed on the auth user id. */}
          <div className="nav-end">
            {session.userId && <NotificationBell userId={session.userId} />}
            <button className={`nav-hamburger${menuOpen ? ' open' : ''}`} onClick={() => setMenuOpen(o => !o)} aria-label="Menu" aria-expanded={menuOpen}>
              <span /><span /><span />
            </button>
          </div>
        </div>
      </nav>

      {menuOpen && <div className="mobile-overlay" onClick={() => setMenuOpen(false)} />}

      <div className={`mobile-menu${menuOpen ? ' open' : ''}`}>
        {user && (
          <div className="mobile-user-row">
            {userInitials && <span className="mobile-avatar">{userInitials}</span>}
            <span className="mobile-user-name">{firstName || displayName}</span>
          </div>
        )}
        {navLinks.map(l => (
          <Link key={l.href} href={l.href} onClick={() => setMenuOpen(false)}>{l.label}</Link>
        ))}
        <ThemeToggle label />
        {user ? (
          <>
            <Link href="/dashboard" onClick={() => setMenuOpen(false)}>Dashboard</Link>
            {hasAnyCapability && <Link href={adminHref} onClick={() => setMenuOpen(false)}>Admin</Link>}
            <button onClick={handleSignOut}>Sign out</button>
          </>
        ) : (
          <>
            <Link href="/login" onClick={() => setMenuOpen(false)}>Sign in</Link>
            {joinOn && <Link href="/club/membership" onClick={() => setMenuOpen(false)}>{joinLabel}</Link>}
          </>
        )}
      </div>
    </>
  )
}
