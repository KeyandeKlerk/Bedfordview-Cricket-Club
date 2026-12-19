'use client'
import Link from 'next/link'
import { useClub } from '@/components/layout/SessionProvider'

const CSS = `
        .auth-page {
          min-height: 100vh;
          padding-top: var(--nav-h);
          display: flex;
          align-items: center;
          justify-content: center;
          padding-bottom: 60px;
          position: relative;
        }
        /* Glow behind card */
        .auth-page::before {
          content: '';
          position: fixed;
          top: 50%; left: 50%;
          transform: translate(-50%, -50%);
          width: 500px; height: 500px;
          background: radial-gradient(circle, rgba(37,99,235,0.1) 0%, transparent 65%);
          pointer-events: none;
        }

        .auth-wrap {
          width: 100%;
          max-width: 420px;
          padding: 24px;
          position: relative; z-index: 1;
        }

        /* Logo mark above card */
        .auth-logo {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          margin-bottom: 32px;
          text-decoration: none;
        }
        .auth-logo-icon {
          width: 40px; height: 40px;
          background: linear-gradient(135deg, #1d4ed8, #0ea5e9);
          border-radius: 10px;
          display: flex; align-items: center; justify-content: center;
          font-family: 'Syne', sans-serif;
          font-size: 13px; font-weight: 800;
          color: #fff;
          box-shadow: 0 4px 16px rgba(29,78,216,0.4);
        }
        .auth-logo-text {
          font-family: 'Syne', sans-serif;
          font-size: 15px; font-weight: 800;
          color: rgb(var(--c-ink));
          letter-spacing: -0.01em;
        }

        .auth-card {
          background: rgb(var(--c-card) / 0.85);
          border: 1px solid rgb(var(--c-blue-mid) / 0.18);
          border-radius: 16px;
          padding: 36px;
          backdrop-filter: blur(20px);
          position: relative;
          overflow: hidden;
        }
        .auth-card::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.5), transparent);
        }

        .auth-title {
          font-family: 'Syne', sans-serif;
          font-size: 26px;
          font-weight: 800;
          color: rgb(var(--c-ink-strong));
          letter-spacing: -0.02em;
          margin-bottom: 6px;
        }
        .auth-sub {
          font-family: 'Outfit', sans-serif;
          color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)));
          font-size: 13px;
          margin-bottom: 28px;
        }
        .auth-sub a {
          color: rgb(var(--c-blue-bright));
          text-decoration: none;
          font-weight: 600;
          transition: color 0.15s;
        }
        .auth-sub a:hover { color: rgb(var(--c-ink-soft)); }

        .error-box {
          background: rgb(var(--c-red) / 0.1);
          border: 1px solid rgb(var(--c-red) / 0.25);
          color: rgb(var(--c-red-soft));
          padding: 12px 16px;
          border-radius: 8px;
          font-family: 'Outfit', sans-serif;
          font-size: 13px;
          margin-bottom: 20px;
          display: flex; align-items: center; gap: 8px;
        }
        .error-box::before { content: '⚠'; font-size: 14px; }

        .auth-field { margin-bottom: 18px; }
        .auth-label {
          display: block;
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
          margin-bottom: 8px;
        }
        .auth-input {
          width: 100%;
          background: rgb(var(--c-surface) / 0.8);
          border: 1px solid rgb(var(--c-blue-mid) / 0.18);
          border-radius: 8px;
          color: rgb(var(--c-ink));
          font-family: 'Outfit', sans-serif;
          font-size: 14px;
          padding: 12px 16px;
          outline: none;
          transition: border-color 0.15s, box-shadow 0.15s;
        }
        .auth-input:focus {
          border-color: rgb(var(--c-blue-bright) / 0.5);
          box-shadow: 0 0 0 3px rgba(37,99,235,0.12);
        }
        .auth-input::placeholder { color: rgb(var(--c-ink-soft) / calc(0.25 * var(--ink-k))); }

        .btn-submit {
          width: 100%;
          height: 48px;
          margin-top: 8px;
          font-size: 14px;
        }
`

/** Club logo mark shown above the auth card (club name/short name from settings). */
export function AuthLogo() {
  const club = useClub()
  return (
    <Link href="/" className="auth-logo">
      <div className="auth-logo-icon">{club.shortName}</div>
      <div className="auth-logo-text">{club.name}</div>
    </Link>
  )
}

/** Shared chrome (logo + card + styles) for the auth screens; mirrors the login page look. */
export default function AuthShell({ title, sub, children }: { title: string; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <style>{CSS}</style>
      <div className="auth-page">
        <div className="auth-wrap">
          <AuthLogo />
          <div className="auth-card">
            <div className="auth-title">{title}</div>
            {sub && <div className="auth-sub">{sub}</div>}
            {children}
          </div>
        </div>
      </div>
    </>
  )
}
