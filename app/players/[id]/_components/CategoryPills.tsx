import type { ProfileState } from '../_lib/usePlayerProfile'

export function CategoryPills({ p }: { p: ProfileState }) {
  const { categoryFilter, setCategoryFilter, availableCategories, hasMultipleCategories } = p
  if (!hasMultipleCategories) return null
  return (
      <div className="category-pills">
        <button
          className={`category-pill${categoryFilter === 'all' ? ' active' : ''}`}
          onClick={() => setCategoryFilter('all')}
        >All</button>
        {availableCategories.includes('senior') && (
          <button
            className={`category-pill${categoryFilter === 'senior' ? ' active' : ''}`}
            onClick={() => setCategoryFilter('senior')}
          >Senior</button>
        )}
        {availableCategories.includes('junior') && (
          <button
            className={`category-pill${categoryFilter === 'junior' ? ' active' : ''}`}
            onClick={() => setCategoryFilter('junior')}
          >Junior</button>
        )}
      </div>
  )
}
