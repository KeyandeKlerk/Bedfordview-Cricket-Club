import type { ProfileState } from '../_lib/usePlayerProfile'

export function ProfileTabs({ p }: { p: ProfileState }) {
  const { tab, setTab, analyticsOff } = p
  return (
      <div className="profile-tabs">
        <button
          className={`profile-tab${tab === 'batting' ? ' active' : ''}`}
          onClick={() => setTab('batting')}
        >
          <span className="profile-tab-icon">🏏</span> Batting
        </button>
        <button
          className={`profile-tab${tab === 'bowling' ? ' active' : ''}`}
          onClick={() => setTab('bowling')}
        >
          <span className="profile-tab-icon">⚾</span> Bowling
        </button>
        <button
          className={`profile-tab${tab === 'fielding' ? ' active' : ''}`}
          onClick={() => setTab('fielding')}
        >
          <span className="profile-tab-icon">🧤</span> Fielding
        </button>
        {!analyticsOff && (
          <button
            className={`profile-tab${tab === 'matchups' ? ' active' : ''}`}
            onClick={() => setTab('matchups')}
          >
            <span className="profile-tab-icon">⚔</span> Matchups
          </button>
        )}
        {!analyticsOff && (
          <button
            className={`profile-tab${tab === 'advanced' ? ' active' : ''}`}
            onClick={() => setTab('advanced')}
          >
            <span className="profile-tab-icon">📊</span> Advanced
          </button>
        )}
      </div>
  )
}
