'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createBrowserDb } from '@/lib/supabase/browser'
import { countUnreadNotifications, subscribeNotifications } from '@/lib/db/content'
import { NOTIFICATIONS_READ_EVENT } from '@/lib/notifications'

export default function NotificationBell({ userId }: { userId: string }) {
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    const db = createBrowserDb()
    let cancelled = false
    const refresh = () => {
      countUnreadNotifications(db).then((n) => { if (!cancelled) setUnread(n) }).catch(() => {})
    }
    refresh()
    // New notifications count up; a read anywhere (Realtime UPDATE, or this tab's /notifications page) recounts.
    const unsubscribe = subscribeNotifications(db, userId, () => setUnread((n) => n + 1), undefined, refresh)
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    window.addEventListener(NOTIFICATIONS_READ_EVENT, refresh)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      unsubscribe()
      window.removeEventListener(NOTIFICATIONS_READ_EVENT, refresh)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId])

  return (
    <Link
      href="/notifications"
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 38,
        height: 38,
        borderRadius: 10,
        background: 'rgb(var(--c-veil) / 0.04)',
        border: '1px solid var(--border)',
        color: unread > 0 ? 'rgb(var(--c-ink-soft))' : 'var(--muted)',
        textDecoration: 'none',
        transition: 'border-color 0.15s, color 0.15s',
        flexShrink: 0,
      }}
      title="Notifications"
    >
      {/* Bell icon */}
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
        <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
      </svg>

      {/* Unread badge */}
      {unread > 0 && (
        <span style={{
          position: 'absolute',
          top: -4,
          right: -4,
          minWidth: 18,
          height: 18,
          borderRadius: 9,
          background: 'linear-gradient(135deg, rgb(var(--c-red)), rgb(var(--c-orange)))',
          color: '#fff',
          fontSize: 10,
          fontWeight: 700,
          fontFamily: 'var(--font-display)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 4px',
          border: '2px solid var(--black)',
          lineHeight: 1,
        }}>
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  )
}
