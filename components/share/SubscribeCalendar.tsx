'use client'
import { useRef, useState } from 'react'
import { calendarPath, webcalUrl, type FeedFilter } from '@/lib/calendar/events'
import ShareStyles from './ShareStyles'
import { useOrigin } from './useOrigin'

/** Subscribe to the fixtures feed (webcal:// opens the calendar app) or copy its URL for "add by URL". */
export default function SubscribeCalendar({ filter }: { filter?: FeedFilter }) {
  const origin = useOrigin()
  const [status, setStatus] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  if (!origin) return null
  const path = calendarPath(filter)
  const https = `${origin}${path}`

  async function copy() {
    try {
      await navigator.clipboard.writeText(https)
      setStatus('Feed URL copied')
    } catch {
      setStatus('Could not copy. Long-press the Subscribe button to copy its link.')
    }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus(''), 2500)
  }

  return (
    <section className="shr-sub" aria-label="Calendar subscription" data-testid="calendar-subscribe">
      <ShareStyles />
      <p>Get these fixtures in your own calendar. They update by themselves.</p>
      <div className="shr-row">
        <a className="shr-btn" href={webcalUrl(origin, path)}>Subscribe (webcal)</a>
        <button type="button" className="shr-btn" onClick={copy}>Copy feed URL</button>
      </div>
      <div className="shr-status" role="status" aria-live="polite">{status}</div>
    </section>
  )
}
