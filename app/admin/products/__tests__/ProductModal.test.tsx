import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import { expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ modules: [] as string[] | null }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useModules: () => m.modules }))

import { ProductModal } from '../_components/ProductModal'

const options = (modules: string[] | null) => {
  m.modules = modules
  const { unmount } = render(<ProductModal product={{}} onClose={() => {}} onSave={async () => {}} saving={false} error={null} isNew readOnly={false} />)
  const select = screen.getByLabelText('Category') as HTMLSelectElement
  const r = { offered: [...select.options].map(o => o.value), chosen: select.value }
  unmount()
  return r
}

it('a new product can only be of a kind the club has', () => {
  expect(options(['shop', 'memberships'])).toEqual({ offered: ['kit', 'membership'], chosen: 'kit' })
  expect(options(['memberships'])).toEqual({ offered: ['membership'], chosen: 'membership' })
  expect(options(['shop'])).toEqual({ offered: ['kit'], chosen: 'kit' })
})
