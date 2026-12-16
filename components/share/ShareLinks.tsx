'use client'
import { useRef, useState, useSyncExternalStore } from 'react'
import { whatsappUrl } from '@/lib/share/text'
import ShareStyles from './ShareStyles'

const subscribe = () => () => {}

/**
 * WhatsApp deep link (always), the device's share sheet when the browser has one, and Copy. The text is built by
 * lib/share/text.ts (it already contains the link), so every route shares the same words.
 */
export default function ShareLinks({ text, title, label = 'Share on WhatsApp' }: { text: string; title: string; label?: string }) {
  const canShare = useSyncExternalStore(subscribe, () => typeof navigator.share === 'function', () => false)
  const [status, setStatus] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function flash(msg: string) {
    setStatus(msg)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus(''), 2500)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      flash('Copied to clipboard')
    } catch {
      flash('Could not copy. Select the text and copy it manually.')
    }
  }

  async function share() {
    try { await navigator.share({ title, text }) } catch { /* cancelled */ }
  }

  return (
    <div>
      <ShareStyles />
      <div className="shr-row">
        <a className="shr-btn shr-wa" href={whatsappUrl(text)} target="_blank" rel="noopener noreferrer">{label}</a>
        {canShare && <button type="button" className="shr-btn" onClick={share}>Share…</button>}
        <button type="button" className="shr-btn" onClick={copy}>Copy text</button>
      </div>
      <div className="shr-status" role="status" aria-live="polite">{status}</div>
    </div>
  )
}
