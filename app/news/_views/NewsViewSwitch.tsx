'use client'
import FilterBar from '@/components/ui/FilterBar'
import { ARTICLE_CATEGORIES } from '@/lib/content/categories'

/** Stories · Photos, kept in `?view=` (redesign §5.6; Photos was /gallery); stories also filter by `?category=`. */
export default function NewsViewSwitch({ category = false }: { category?: boolean }) {
  return (
    <FilterBar view={{ label: 'Show', fallback: 'stories', options: [{ value: 'stories', label: 'Stories' }, { value: 'photos', label: 'Photos' }] }}
      selects={category ? [{ param: 'category', label: 'Category', options: [{ value: '', label: 'All categories' }, ...ARTICLE_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))] }] : []} />
  )
}
