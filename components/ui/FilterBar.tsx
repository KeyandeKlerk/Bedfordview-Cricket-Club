'use client'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import Segmented, { type SegmentOption } from './Segmented'
import { Select, type SelectOption } from './Field'
import s from './ui.module.css'

export type FilterSelect = { param: string; label: string; options: SelectOption[] }

/** The URL with one query parameter set, or removed when empty. Other parameters are kept. */
export function withParam(pathname: string, params: URLSearchParams, key: string, value: string): string {
  const next = new URLSearchParams(params)
  if (value) next.set(key, value); else next.delete(key)
  const q = next.toString()
  return q ? `${pathname}?${q}` : pathname
}

/**
 * The same filter shape on every list (redesign §3.4): a view switch, then selects (team, season, …), all kept
 * in the URL (`?view=&team=&season=`) so a filtered list can be linked to. An empty select value removes its
 * parameter. On a phone the selects wrap under the switch; nothing scrolls sideways.
 */
export default function FilterBar({ view, selects = [] }: {
  view?: { label: string; param?: string; options: SegmentOption[]; fallback: string }
  selects?: FilterSelect[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const go = (key: string, value: string) => router.replace(withParam(pathname, new URLSearchParams(params.toString()), key, value), { scroll: false })
  const viewParam = view?.param ?? 'view'
  return (
    <div className={s.filterBar}>
      {view && (
        <Segmented label={view.label} options={view.options} value={params.get(viewParam) ?? view.fallback}
          onChange={(v) => go(viewParam, v === view.fallback ? '' : v)} />
      )}
      {selects.map((f) => (
        <Select key={f.param} label={f.label} options={f.options} value={params.get(f.param) ?? ''}
          onChange={(e) => go(f.param, e.target.value)} />
      ))}
    </div>
  )
}
