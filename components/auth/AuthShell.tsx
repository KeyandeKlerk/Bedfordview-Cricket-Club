'use client'
import Image from 'next/image'
import Link from 'next/link'
import { useClub } from '@/components/layout/SessionProvider'

const CSS = `
        .auth-page { min-height: 100vh; padding: calc(var(--nav-h) + 24px) 16px 60px; display: flex; align-items: flex-start; justify-content: center; }
        .auth-wrap { width: 100%; max-width: 420px; }
        .auth-logo { display: flex; flex-direction: column; align-items: center; gap: 10px; margin-bottom: 20px; text-decoration: none; }
        .auth-logo-icon, .auth-logo-img {
          width: 56px; height: 56px; border-radius: 14px; flex-shrink: 0; object-fit: cover;
          display: flex; align-items: center; justify-content: center; overflow: hidden;
          background: var(--accent); color: #fff; font: 800 15px var(--font-display), sans-serif; letter-spacing: -0.02em;
        }
        .auth-logo-img { background: none; box-shadow: 0 0 0 1px var(--border); }
        .auth-logo-text { font: 700 16px var(--font-display), sans-serif; color: var(--text); text-align: center; }
        .auth-card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 28px; }
        .auth-title { font: 800 26px/1.2 var(--font-display), sans-serif; color: var(--text); letter-spacing: -0.02em; margin: 0 0 6px; }
        .auth-sub { color: var(--muted); font-size: 15px; margin-bottom: 24px; }
        .auth-sub a { color: var(--link); font-weight: 600; text-decoration: none; }
        .auth-sub a:hover { text-decoration: underline; }
        .error-box { background: var(--bad-bg); color: var(--bad); padding: 12px 14px; border-radius: 8px; font-size: 15px; margin-bottom: 18px; }
        .auth-field { margin-bottom: 16px; }
        .auth-label { display: block; font-size: 14px; font-weight: 600; color: var(--text); margin-bottom: 6px; text-transform: none; letter-spacing: 0; }
        .auth-input {
          width: 100%; min-height: 48px; padding: 0 14px; border-radius: 8px; outline: none;
          background: var(--bg, transparent); border: 1px solid var(--border-strong); color: var(--text); font: 16px var(--font-body), sans-serif;
        }
        select.auth-input { padding-right: 8px; }
        .auth-input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
        .auth-input::placeholder { color: var(--muted); opacity: 0.7; }
        .btn-submit { width: 100%; min-height: 48px; margin-top: 8px; font-size: 16px; }
        @media (max-width: 380px) { .auth-card { padding: 20px; } }
`

/** Club logo mark shown above the auth card (club name/short name from settings). */
export function AuthLogo() {
  const club = useClub()
  return (
    <Link href="/" className="auth-logo">
      {club.logoUrl
        ? <Image src={club.logoUrl} alt="" className="auth-logo-img" width={56} height={56} />
        : <span className="auth-logo-icon" aria-hidden="true">{club.shortName}</span>}
      <span className="auth-logo-text">{club.name}</span>
    </Link>
  )
}

/** The auth screens (redesign §5.8): one centred card (max 420px), crest at the top, labelled 48px inputs. */
export default function AuthShell({ title, sub, children }: { title: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <style>{CSS}</style>
      <div className="auth-page">
        <div className="auth-wrap">
          <AuthLogo />
          <div className="auth-card">
            <h1 className="auth-title">{title}</h1>
            {sub && <div className="auth-sub">{sub}</div>}
            {children}
          </div>
        </div>
      </div>
    </>
  )
}
