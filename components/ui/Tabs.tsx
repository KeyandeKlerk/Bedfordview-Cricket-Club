'use client'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useId, useRef } from 'react'
import { withParam } from './FilterBar'
import s from './ui.module.css'

export type Tab = { id: string; label: string }

/**
 * Underline tabs (redesign §3.7) with tablist / tab / tabpanel roles and arrow keys (Home / End too). The chosen
 * tab is kept in the URL (`?tab=`, the first tab = no parameter) so a tab can be linked to.
 */
export default function Tabs({ label, tabs, param = 'tab', children }: {
  label: string
  tabs: Tab[]
  param?: string
  /**
   * The panel for the chosen tab: a function of the tab, or (from a server page, which renders only the chosen
   * panel from its own `?tab=`) the panel itself.
   */
  children: ((tab: string) => React.ReactNode) | React.ReactNode
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const base = useId()
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const asked = params.get(param)
  const current = tabs.find((t) => t.id === asked)?.id ?? tabs[0]!.id
  const choose = (id: string) => {
    router.replace(withParam(pathname, new URLSearchParams(params.toString()), param, id === tabs[0]!.id ? '' : id), { scroll: false })
  }
  const move = (to: number) => {
    const i = (to + tabs.length) % tabs.length
    choose(tabs[i]!.id)
    refs.current[i]?.focus()
  }
  const at = tabs.findIndex((t) => t.id === current)
  return (
    <div>
      <div role="tablist" aria-label={label} className={s.tabList}
        onKeyDown={(e) => {
          const keys: Record<string, number> = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }
          if (e.key in keys) { e.preventDefault(); move(keys[e.key]!) }
        }}>
        {tabs.map((t, i) => (
          <button key={t.id} ref={(el) => { refs.current[i] = el }} type="button" role="tab" id={`${base}-${t.id}`}
            aria-selected={t.id === current} aria-controls={`${base}-panel`} tabIndex={t.id === current ? 0 : -1}
            className={s.tab} onClick={() => choose(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-${current}`} tabIndex={0}>
        {typeof children === 'function' ? children(current) : children}
      </div>
    </div>
  )
}
