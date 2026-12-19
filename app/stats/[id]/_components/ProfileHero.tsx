import Link from 'next/link'
import type { ProfileState } from '../_lib/usePlayerProfile'

export function ProfileHero({ p }: { p: ProfileState }) {
  const { player, loading, notFound } = p
  return (
  <div className="page-hero">
    <div className="container">
      <Link href="/stats" className="back-link">← Back to Stats</Link>
      <div className="section-label">Player Profile</div>
      {loading ? (
        <h1 style={{ color: 'rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)))' }}>Loading…</h1>
      ) : notFound ? (
        <h1 style={{ color: 'rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)))' }}>Player Not Found</h1>
      ) : player ? (
        <>
          <h1>{player.display_name}</h1>
          {player.nickname && (
            <div className="player-nickname">&ldquo;{player.nickname}&rdquo;</div>
          )}
          <div className="player-meta">
            {player.batting_style && (
              <span className="player-style-badge">🏏 {player.batting_style}</span>
            )}
            {player.bowling_style && (
              <span className="player-style-badge">⚾ {player.bowling_style}</span>
            )}
            <span className={player.is_active ? 'active-badge' : 'inactive-badge'}>
              {player.is_active ? 'Active' : 'Inactive'}
            </span>
          </div>
        </>
      ) : null}
    </div>
  </div>
  )
}
