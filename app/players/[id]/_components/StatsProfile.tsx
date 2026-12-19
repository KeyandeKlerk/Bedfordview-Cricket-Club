'use client'
import Link from 'next/link'
import { usePlayerProfile } from '../_lib/usePlayerProfile'
import { ProfileStyles } from './ProfileStyles'
import { ProfileHero } from './ProfileHero'
import { GeneralInsights } from './GeneralInsights'
import { ProfileTabs } from './ProfileTabs'
import { CategoryPills } from './CategoryPills'
import { BattingTab } from './BattingTab'
import { BowlingTab } from './BowlingTab'
import { FieldingTab } from './FieldingTab'
import { MatchupsTab } from './MatchupsTab'
import { AdvancedTab } from './AdvancedTab'

/** A player's page with statistics (scoring module): profile, insights and the batting, bowling, fielding tabs. */
export default function StatsProfile() {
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
              <Link href="/players" className="btn btn-outline">← All players</Link>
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
