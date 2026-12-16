import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { DbError } from '@/lib/db/errors'

const m = vi.hoisted(() => ({ record: vi.fn(), get: vi.fn() }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useClub: () => ({ shortName: 'BCC' }) }))
vi.mock('@/lib/db/cricket', () => ({ recordMatchResult: m.record, getMatch: m.get }))

import ResultForm, { canEnterResult } from '../ResultForm'

const match = { id: 'm1', opponent: { canonical_name: 'Hillcrest' }, result_type: null, margin_runs: null, margin_wickets: null, our_score: null, their_score: null } as never
const saved = vi.fn()
const show = (o: object = {}) => render(<ResultForm match={{ ...(match as object), ...o } as never} readOnly={false} onClose={vi.fn()} onSaved={saved} />)

beforeEach(() => { vi.clearAllMocks(); m.record.mockResolvedValue('BCC won'); m.get.mockResolvedValue({ id: 'm1', result_text: 'BCC won' }) })

it('offered once the match has started and only when it was not scored here', () => {
  const now = Date.parse('2026-12-10T12:00:00Z')
  const past = { status: 'upcoming', match_date: '2026-12-10T09:00:00Z', toss_decision: null } as const
  expect(canEnterResult(past, now)).toBe(true)
  expect(canEnterResult({ ...past, match_date: '2026-12-11T09:00:00Z' }, now)).toBe(false)
  expect(canEnterResult({ ...past, status: 'completed' }, now)).toBe(true)
  expect(canEnterResult({ ...past, status: 'completed', toss_decision: 'bat' }, now)).toBe(false)
  for (const status of ['in_progress', 'innings_break', 'cancelled'] as const) expect(canEnterResult({ ...past, status }, now)).toBe(false)
})

it('saves a win with its margin and scores', async () => {
  show()
  await userEvent.selectOptions(screen.getByLabelText('Result'), 'win')
  await userEvent.type(screen.getByLabelText('Won by (optional)'), '3')
  await userEvent.selectOptions(screen.getByLabelText('Runs or wickets'), 'wickets')
  await userEvent.type(screen.getByLabelText('BCC score (optional)'), '150/7')
  await userEvent.click(screen.getByRole('button', { name: 'Save result' }))
  expect(m.record).toHaveBeenCalledWith({}, 'm1', { result_type: 'win', margin_wickets: 3, our_score: '150/7', their_score: '' })
  expect(saved).toHaveBeenCalledWith({ id: 'm1', result_text: 'BCC won' })
})

it('a corrected result starts from what was entered; a margin left over is dropped for a tie', async () => {
  show({ result_type: 'loss', margin_runs: 12, our_score: '90' })
  expect(screen.getByLabelText('Won by (optional)')).toHaveValue('12')
  await userEvent.selectOptions(screen.getByLabelText('Result'), 'tie')
  expect(screen.queryByLabelText('Won by (optional)')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Save result' }))
  expect(m.record).toHaveBeenCalledWith({}, 'm1', { result_type: 'tie', our_score: '90', their_score: '' })
})

it('says what is wrong and keeps what was typed', async () => {
  show()
  await userEvent.click(screen.getByRole('button', { name: 'Save result' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Choose the result.')
  await userEvent.selectOptions(screen.getByLabelText('Result'), 'win')
  await userEvent.type(screen.getByLabelText('Won by (optional)'), '16')
  await userEvent.selectOptions(screen.getByLabelText('Runs or wickets'), 'wickets')
  await userEvent.click(screen.getByRole('button', { name: 'Save result' }))
  expect(screen.getByRole('alert')).toHaveTextContent('from 1 to 15')
  expect(m.record).not.toHaveBeenCalled()
  await userEvent.selectOptions(screen.getByLabelText('Runs or wickets'), 'runs')
  m.record.mockRejectedValue(new DbError('LOCK_HELD'))
  await userEvent.click(screen.getByRole('button', { name: 'Save result' }))
  expect(screen.getByRole('alert')).toHaveTextContent('open for scoring')
  expect(screen.getByLabelText('Won by (optional)')).toHaveValue('16')
  expect(saved).not.toHaveBeenCalled()
})
