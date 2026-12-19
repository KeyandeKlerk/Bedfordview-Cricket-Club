import type { ProfileState } from '../_lib/usePlayerProfile'
import type { ProfileTab } from '../_lib/types'

/** Overview · Batting · Bowling · Fielding, plus Matchups and Advanced with analytics (redesign §5.4). */
export function ProfileTabs({ p }: { p: ProfileState }) {
  const { tab, setTab, analyticsOff } = p
  const tabs: { id: ProfileTab; label: string }[] = [
    { id: 'overview', label: 'Overview' }, { id: 'batting', label: 'Batting' }, { id: 'bowling', label: 'Bowling' }, { id: 'fielding', label: 'Fielding' },
    ...(analyticsOff ? [] : [{ id: 'matchups' as const, label: 'Matchups' }, { id: 'advanced' as const, label: 'Advanced' }]),
  ]
  const move = (e: React.KeyboardEvent, i: number) => {
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null
    if (to === null) return
    e.preventDefault()
    const next = tabs[(to + tabs.length) % tabs.length]!
    setTab(next.id)
    document.getElementById(`profile-tab-${next.id}`)?.focus()
  }
  return (
    <div className="profile-tabs" role="tablist" aria-label="Player">
      {tabs.map((t, i) => (
        <button key={t.id} id={`profile-tab-${t.id}`} role="tab" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1}
          className={`profile-tab${tab === t.id ? ' active' : ''}`} onClick={() => setTab(t.id)} onKeyDown={(e) => move(e, i)}>
          {t.label}
        </button>
      ))}
    </div>
  )
}
