'use client'
import { useEffect, useState } from 'react'

/**
 * TEMPORARY (iOS 26 blank-scorer investigation): open the scorer with ?diag=1 to see what the device lays out and
 * which element is on top at points down the screen. Renders nothing without the flag.
 */
function describe(el: Element | null): string {
  if (!el) return '-'
  const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
  const cs = getComputedStyle(el)
  const r = el.getBoundingClientRect()
  const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24)
  return `${el.tagName.toLowerCase()}${cls} ${cs.position} z${cs.zIndex} bg:${cs.backgroundColor} ${Math.round(r.top)}..${Math.round(r.bottom)} "${text}"`
}

function snapshot(): string[] {
  const vv = window.visualViewport
  const de = document.documentElement.getBoundingClientRect(), bd = document.body.getBoundingClientRect()
  const out = [
    `v3 html ${Math.round(de.height)} body ${Math.round(bd.height)} sl-left:${getComputedStyle(document.querySelector('.sl-left') ?? document.body).position}`,
    `inner ${innerWidth}x${innerHeight} client ${document.documentElement.clientWidth}x${document.documentElement.clientHeight}`,
    `vv ${vv ? `${Math.round(vv.width)}x${Math.round(vv.height)} top${Math.round(vv.offsetTop)} scale${vv.scale.toFixed(2)}` : 'none'} scrollY ${Math.round(scrollY)}`,
  ]
  for (const sel of ['.scoring-layout', '.sl-left', '.sl-top', '.sl-match', '.sl-pad']) {
    const el = document.querySelector(sel)
    if (!el) { out.push(`${sel}: missing`); continue }
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
    out.push(`${sel}: ${Math.round(r.top)}..${Math.round(r.bottom)} h${Math.round(r.height)} ${cs.display} vis:${cs.visibility} op:${cs.opacity}`)
  }
  for (const f of [0.15, 0.35, 0.55, 0.75, 0.9]) {
    const y = Math.round(innerHeight * f)
    const stack = document.elementsFromPoint(innerWidth / 2, y).filter((e) => !e.closest('[data-scorer-diag]')).slice(0, 3)
    out.push(`@${y}: ${stack.map(describe).join('  >  ')}`)
  }
  const fixed = [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).position === 'fixed' && !e.closest('[data-scorer-diag]'))
  out.push(`fixed (${fixed.length}): ${fixed.slice(0, 6).map(describe).join(' | ')}`)
  out.push(navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 110))
  return out
}

export default function ScorerDiagnostics() {
  const [lines, setLines] = useState<string[] | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('diag')) return
    const onError = (e: ErrorEvent) => setErrors((x) => [...x, e.message].slice(-3))
    const onRejection = (e: PromiseRejectionEvent) => setErrors((x) => [...x, String(e.reason)].slice(-3))
    addEventListener('error', onError)
    addEventListener('unhandledrejection', onRejection)
    const tick = () => setLines(snapshot())
    const t = setTimeout(tick, 1500)
    const i = setInterval(tick, 4000)
    return () => { clearTimeout(t); clearInterval(i); removeEventListener('error', onError); removeEventListener('unhandledrejection', onRejection) }
  }, [])
  if (!lines) return null
  return (
    <div data-scorer-diag style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 2147483647, maxHeight: '45%', overflow: 'auto',
      background: '#ffeb3b', color: '#000', font: '10px/1.3 monospace', padding: 6, wordBreak: 'break-all',
    }}>
      {lines.map((l, i) => <div key={i}>{l}</div>)}
      {errors.map((e, i) => <div key={`e${i}`} style={{ color: '#b00020' }}>ERR {e}</div>)}
    </div>
  )
}
