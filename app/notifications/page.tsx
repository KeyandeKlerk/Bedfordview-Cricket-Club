'use client'
import { useEffect, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createBrowserDb } from '@/lib/supabase/browser'
import { getEmailNotifications, listNotifications, markNotificationsRead, setEmailNotifications, subscribeNotifications, type Notification } from '@/lib/db/content'
import { NOTIFICATIONS_READ_EVENT, notificationIcon, notificationLink } from '@/lib/notifications'
import { PAGE_SIZE } from '@/lib/db/paging'
import { toDbError } from '@/lib/db/errors'
import { useSession } from '@/components/layout/SessionProvider'

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(dateStr).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })
}

export default function NotificationsPage() {
  const router = useRouter()
  const { userId } = useSession()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)
  const [markingAll, setMarkingAll] = useState(false)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [emailOn, setEmailOn] = useState<boolean | null>(null)
  const [savingEmail, setSavingEmail] = useState(false)

  const loadPage = useCallback(async (p: number) => {
    const rows = await listNotifications(createBrowserDb(), { page: p })
    setHasMore(rows.length === PAGE_SIZE)
    setNotifications(ns => {
      const seen = new Set(ns.map(n => n.id))
      return p === 0 ? rows : [...ns, ...rows.filter(r => !seen.has(r.id))]
    })
  }, [])

  useEffect(() => {
    if (!userId) { router.push('/login'); return }
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
    loadPage(0)
      .catch(e => { if (!cancelled) setError(toDbError(e).message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    getEmailNotifications(createBrowserDb(), userId)
      .then(v => { if (!cancelled) setEmailOn(v) })
      .catch(() => { /* the toggle stays hidden */ })
    // Subscribe synchronously so the cleanup is always returned to React (P2-16).
    const unsubscribe = subscribeNotifications(createBrowserDb(), userId, n => {
      setNotifications(ns => (ns.some(x => x.id === n.id) ? ns : [n, ...ns]))
    })
    return () => { cancelled = true; unsubscribe() }
  }, [userId, router, loadPage])

  async function loadMore() {
    setLoadingMore(true)
    try { await loadPage(page + 1); setPage(p => p + 1) }
    catch (e) { setError(toDbError(e).message) }
    finally { setLoadingMore(false) }
  }

  async function markRead(ids: string[]) {
    if (ids.length === 0) return
    try {
      await markNotificationsRead(createBrowserDb(), ids)
      const now = new Date().toISOString()
      const set = new Set(ids)
      setNotifications(ns => ns.map(n => set.has(n.id) && !n.read_at ? { ...n, read_at: now } : n))
      window.dispatchEvent(new Event(NOTIFICATIONS_READ_EVENT))
    } catch (e) {
      setError(toDbError(e).message)
    }
  }

  async function toggleEmail(next: boolean) {
    setSavingEmail(true)
    setEmailOn(next)
    try {
      await setEmailNotifications(createBrowserDb(), next)
    } catch (e) {
      setEmailOn(!next)
      setError(toDbError(e).message)
    } finally {
      setSavingEmail(false)
    }
  }

  async function markAllRead() {
    setMarkingAll(true)
    await markRead(notifications.filter(n => !n.read_at).map(n => n.id))
    setMarkingAll(false)
  }

  const unreadCount = notifications.filter(n => !n.read_at).length

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ color: 'var(--muted)', fontSize: 14 }}>Loading…</div>
    </div>
  )

  return (
    <>
      <style>{`
        .notif-wrap { min-height: 100vh; padding-bottom: 60px; }
        .notif-hero {
          background: linear-gradient(180deg, rgb(var(--c-bg-deep)) 0%, rgb(var(--c-bg)) 100%);
          border-bottom: 1px solid var(--border);
          padding: calc(var(--nav-h) + 32px) 0 32px; margin-bottom: 0;
        }
        .notif-eyebrow {
          font-family: var(--font-display); font-size: 10px; font-weight: 700;
          letter-spacing: 0.25em; text-transform: uppercase; color: var(--accent-text);
          margin-bottom: 10px; display: flex; align-items: center; gap: 10px;
        }
        .notif-eyebrow::before { content:''; display:inline-block; width:20px; height:1px; background:var(--accent-text); }
        .notif-title { font-family: var(--font-display); font-size: clamp(22px,4vw,36px); font-weight: 800; color: rgb(var(--c-ink-strong)); margin: 0 0 6px; }
        .notif-body { max-width: 600px; margin: 0 auto; }
        .notif-toolbar {
          display: flex; align-items: center; justify-content: space-between;
          padding: 16px 20px; border-bottom: 1px solid var(--border);
          position: sticky; top: var(--nav-h); background: rgb(var(--c-bg)); z-index: 10;
        }
        .notif-item {
          display: flex; gap: 14px; padding: 16px 20px;
          border-bottom: 1px solid rgb(var(--c-veil) / 0.04);
          cursor: pointer; transition: background 0.1s; text-decoration: none;
          align-items: flex-start;
        }
        .notif-item:hover { background: rgb(var(--c-veil) / 0.02); }
        .notif-item.unread { background: rgb(var(--c-blue-mid) / 0.04); }
        .notif-icon {
          width: 40px; height: 40px; border-radius: 12px; flex-shrink: 0;
          background: rgb(var(--c-veil) / 0.05); border: 1px solid var(--border);
          display: flex; align-items: center; justify-content: center; font-size: 18px;
        }
        .notif-content { flex: 1; min-width: 0; }
        .notif-item-title { font-weight: 600; font-size: 14px; color: var(--text); margin-bottom: 3px; }
        .notif-item-body { font-size: 13px; color: var(--muted); line-height: 1.5; }
        .notif-time { font-size: 11px; color: var(--muted); white-space: nowrap; flex-shrink: 0; margin-top: 2px; }
        .unread-dot {
          width: 8px; height: 8px; border-radius: 50%; background: rgb(var(--c-blue-mid));
          flex-shrink: 0; margin-top: 6px;
        }
        .notif-email {
          display: flex; align-items: center; gap: 10px; padding: 12px 20px;
          border-bottom: 1px solid var(--border); font-size: 13px; color: var(--muted); cursor: pointer;
        }
        .notif-email input { width: 18px; height: 18px; accent-color: rgb(var(--c-blue-mid)); }
        .empty-state { padding: 80px 20px; text-align: center; color: var(--muted); font-size: 14px; }
      `}</style>

      <div className="notif-wrap">
        <div className="notif-hero">
          <div className="container">
            <div className="notif-eyebrow">Inbox</div>
            <h1 className="notif-title">
              Notifications
              {unreadCount > 0 && (
                <span style={{ marginLeft: 12, fontSize: 16, fontWeight: 700, color: 'rgb(var(--c-ink-soft))' }}>
                  {unreadCount} unread
                </span>
              )}
            </h1>
          </div>
        </div>

        <div className="notif-body">
          <div className="notif-toolbar">
            <button
              className="btn btn-ghost"
              style={{ padding: '6px 12px', fontSize: 13 }}
              onClick={() => router.back()}
            >
              ← Back
            </button>
            {unreadCount > 0 && (
              <button
                className="btn btn-ghost"
                style={{ padding: '6px 12px', fontSize: 13 }}
                disabled={markingAll}
                onClick={markAllRead}
              >
                {markingAll ? 'Marking…' : 'Mark all read'}
              </button>
            )}
          </div>

          {emailOn !== null && (
            <label className="notif-email" data-testid="email-notifications">
              <input
                type="checkbox"
                checked={emailOn}
                disabled={savingEmail}
                onChange={e => toggleEmail(e.target.checked)}
              />
              <span>Also send my notifications by email</span>
            </label>
          )}

          {error && (
            <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgb(var(--c-red) / 0.1)', border: '1px solid rgb(var(--c-red) / 0.3)', color: 'rgb(var(--c-red-soft))', fontSize: 13, marginBottom: 16 }}>
              {error}
            </div>
          )}

          {notifications.length === 0 ? (
            <div className="empty-state">
              <div style={{ fontSize: 40, marginBottom: 12 }}>🔔</div>
              <div>No notifications yet</div>
            </div>
          ) : (
            notifications.map(n => {
              const isUnread = !n.read_at
              const href = notificationLink(n.type, n.data as Record<string, unknown> | null)
              const icon = notificationIcon(n.type)

              const content = (
                <>
                  <div className={`notif-icon`}>{icon}</div>
                  <div className="notif-content">
                    <div className="notif-item-title">{n.title}</div>
                    <div className="notif-item-body">{n.body}</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
                    <span className="notif-time">{timeAgo(n.created_at)}</span>
                    {isUnread && <span className="unread-dot" />}
                  </div>
                </>
              )

              if (href) {
                return (
                  <Link
                    key={n.id}
                    href={href}
                    className={`notif-item${isUnread ? ' unread' : ''}`}
                    onClick={() => { if (isUnread) markRead([n.id]) }}
                  >
                    {content}
                  </Link>
                )
              }

              return (
                <div
                  key={n.id}
                  className={`notif-item${isUnread ? ' unread' : ''}`}
                  onClick={() => { if (isUnread) markRead([n.id]) }}
                >
                  {content}
                </div>
              )
            })
          )}

          {hasMore && (
            <div style={{ textAlign: 'center', marginTop: 12 }}>
              <button className="btn btn-ghost" style={{ padding: '6px 16px', fontSize: 13 }} disabled={loadingMore} onClick={loadMore}>
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
