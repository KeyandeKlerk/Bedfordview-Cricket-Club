'use client'
import Link from 'next/link'
import { usePlayerProfile } from './_lib/usePlayerProfile'
import { ProfileStyles } from './_components/ProfileStyles'
import { ProfileHero } from './_components/ProfileHero'
import { GeneralInsights } from './_components/GeneralInsights'
import { ProfileTabs } from './_components/ProfileTabs'
import { CategoryPills } from './_components/CategoryPills'
import { BattingTab } from './_components/BattingTab'
import { BowlingTab } from './_components/BowlingTab'
import { FieldingTab } from './_components/FieldingTab'
import { MatchupsTab } from './_components/MatchupsTab'
import { AdvancedTab } from './_components/AdvancedTab'

export default function PlayerProfilePage() {
  const p = usePlayerProfile()
  const { loading, notFound, tab } = p

  return (
    <>
      <ProfileStyles />

      <div className="player-profile-page">

        {/* Hero */}
        <ProfileHero p={p} />

        {loading ? (
          <div className="profile-loading">Loading player stats…</div>
        ) : notFound ? (
          <div className="container">
            <div className="not-found-box">
              <h2>Player Not Found</h2>
              <p>No player exists with this ID.</p>
              <Link href="/stats" className="btn btn-outline">← Back to Stats</Link>
            </div>
          </div>
        ) : (
          <div className="container" style={{ paddingBottom: 80 }}>
            {/* ── GENERAL INSIGHTS (always visible) ── */}
            <GeneralInsights p={p} />

            {/* Tabs */}
            <ProfileTabs p={p} />

            {/* Category pills — only shown when player has both senior and junior data */}
            <CategoryPills p={p} />

            {/* ── BATTING TAB ── */}
            {tab === 'batting' && <BattingTab p={p} />}

            {/* ── BOWLING TAB ── */}
            {tab === 'bowling' && <BowlingTab p={p} />}

            {/* ── FIELDING TAB ── */}
            {tab === 'fielding' && <FieldingTab p={p} />}

            {/* ── MATCHUPS TAB ── */}
            {tab === 'matchups' && <MatchupsTab p={p} />}

            {/* ── ADVANCED TAB ── */}
            {tab === 'advanced' && <AdvancedTab p={p} />}
          </div>
        )}
      </div>
    </>
  )
}
