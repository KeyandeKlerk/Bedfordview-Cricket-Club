import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ modules: [] as string[] | null, caps: [] as string[] }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND_PAGE') } }))
vi.mock('@/lib/supabase/server', () => ({ createServerDb: async () => ({}) }))
vi.mock('@/lib/db/session', () => ({ getSession: async () => ({ capabilities: m.caps }) }))
vi.mock('@/lib/modules-server', () => ({ getEnabledModules: async () => m.modules }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'),
  useSession: () => ({ capabilities: m.caps }),
  useClub: () => ({ name: 'Riverside CC', shortName: 'RCC', logoUrl: null }),
}))

import ModuleGate from '../ModuleGate'

const open = async () => render(await ModuleGate({ module: 'shop', children: <p>The page</p> }))

describe('ModuleGate', () => {
  beforeEach(() => { m.modules = []; m.caps = [] })

  it('opens the page when the module is on', async () => {
    m.modules = ['shop']
    await open()
    expect(screen.getByText('The page')).toBeInTheDocument()
  })

  it('tells staff the module is off', async () => {
    m.caps = ['coach']
    await open()
    expect(screen.getByTestId('feature-off-shop')).toHaveTextContent('isn’t on your plan')
    expect(screen.queryByText('The page')).toBeNull()
  })

  it('is "not found" for visitors and members', async () => {
    await expect(open()).rejects.toThrow('NOT_FOUND_PAGE')
  })

  it('a page shared by two modules opens when either is on, and names the first when both are off', async () => {
    const shared = async () => render(await ModuleGate({ module: ['shop', 'memberships'], children: <p>Shared page</p> }))
    m.modules = ['memberships']
    await shared()
    expect(screen.getByText('Shared page')).toBeInTheDocument()
    m.modules = []; m.caps = ['shop']
    await shared()
    expect(screen.getByTestId('feature-off-shop')).toBeInTheDocument()
  })

  it('opens the page when the module list could not be read', async () => {
    m.modules = null
    await open()
    expect(screen.getByText('The page')).toBeInTheDocument()
  })
})
