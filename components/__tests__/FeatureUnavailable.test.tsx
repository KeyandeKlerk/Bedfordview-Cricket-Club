import { afterEach, describe, expect, it, vi } from 'vitest'
import { wordsFor } from '@/lib/wording'
import { render, screen } from '@testing-library/react'
import FeatureUnavailable from '../FeatureUnavailable'
import { upgradeMailto } from '@/lib/modules'

const session = { capabilities: [] as string[] }
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'),
  useSession: () => ({ userId: 'u', email: null, roles: [], playerId: null, dependantIds: [], coachedTeamIds: null, ...session }),
  useClub: () => ({ name: 'Riverside CC', shortName: 'RCC', logoUrl: null }),
}))

afterEach(() => { vi.unstubAllEnvs(); session.capabilities = [] })

describe('FeatureUnavailable (P3-4)', () => {
  it('members and visitors see a neutral line: no plan or upgrade language', () => {
    render(<FeatureUnavailable feature="shop" />)
    const note = screen.getByTestId('feature-off-shop')
    expect(note).toHaveTextContent('The shop isn’t available')
    expect(note.textContent).not.toMatch(/plan|upgrade|provider/i)
    expect(note.querySelector('a')).toBeNull()
  })

  it('admins learn it is a plan matter and get the operator mailto', () => {
    vi.stubEnv('NEXT_PUBLIC_OPERATOR_CONTACT_EMAIL', 'ops@provider.test')
    session.capabilities = ['admin']
    render(<FeatureUnavailable feature="analytics" />)
    expect(screen.getByTestId('feature-off-analytics')).toHaveTextContent('Analytics isn’t on your plan')
    const link = screen.getByRole('link', { name: 'ops@provider.test' })
    expect(link).toHaveAttribute('href', 'mailto:ops@provider.test?subject=Add%20Analytics%20for%20Riverside%20CC')
  })

  it('admins without an operator email are told to contact their provider', () => {
    session.capabilities = ['admin']
    render(<FeatureUnavailable feature="juniors" />)
    expect(screen.getByTestId('feature-off-juniors')).toHaveTextContent('Contact your provider to add it.')
  })

  it('other staff are told to ask an admin, without the contact', () => {
    vi.stubEnv('NEXT_PUBLIC_OPERATOR_CONTACT_EMAIL', 'ops@provider.test')
    session.capabilities = ['shop']
    render(<FeatureUnavailable feature="shop" />)
    expect(screen.getByTestId('feature-off-shop')).toHaveTextContent('Ask an admin to add it.')
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('upgradeMailto', () => {
  it('null without a valid operator email', () => {
    expect(upgradeMailto('shop', 'X', null)).toBeNull()
  })
})
