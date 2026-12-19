import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'

const nav = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => '/matches',
  useSearchParams: () => nav.params,
}))

import Button from '../Button'
import Badge from '../Badge'
import PageHeader from '../PageHeader'
import EmptyState from '../EmptyState'
import Icon, { ICON_NAMES } from '../Icon'
import { Checkbox, Input, Select } from '../Field'
import Segmented from '../Segmented'
import FilterBar, { withParam } from '../FilterBar'
import Menu from '../Menu'
import { Avatar, ListGroup, ListRow } from '../ListRow'
import DataTable from '../DataTable'
import StatTile from '../StatTile'
import Tabs from '../Tabs'
import Sheet from '../Sheet'
import { ToastProvider, useToast } from '../Toast'

beforeEach(() => { nav.params = new URLSearchParams(); nav.replace.mockReset() })

function setPhone(phone: boolean) {
  window.matchMedia = ((q: string) => ({
    matches: phone && q.includes('max-width: 639px'), media: q,
    addEventListener: () => {}, removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

describe('Button', () => {
  it('is a button by default and a link with href', () => {
    render(<><Button variant="primary">Save</Button><Button href="/matches">See all matches</Button></>)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button')
    expect(screen.getByRole('link', { name: 'See all matches' })).toHaveAttribute('href', '/matches')
  })
  it('shows why it is disabled, tied to the button', () => {
    render(<Button disabled disabledReason="Needs a connection">Start scoring</Button>)
    const b = screen.getByRole('button', { name: 'Start scoring' })
    expect(b).toBeDisabled()
    expect(b).toHaveAccessibleDescription('Needs a connection')
  })
  it('loading: disabled and busy, keeps its label', () => {
    const onClick = vi.fn()
    render(<Button loading onClick={onClick}>Send renewal</Button>)
    const b = screen.getByRole('button', { name: 'Send renewal' })
    expect(b).toBeDisabled()
    expect(b).toHaveAttribute('aria-busy', 'true')
    fireEvent.click(b)
    expect(onClick).not.toHaveBeenCalled()
  })
})

describe('Badge, PageHeader, EmptyState, Icon', () => {
  it('a badge always carries a word; live says Live', () => {
    render(<><Badge tone="good">Won</Badge><Badge tone="live" /></>)
    expect(screen.getByText('Won')).toBeInTheDocument()
    expect(screen.getByText('Live')).toBeInTheDocument()
  })
  it('the header is the page heading, with an optional back link and one action', () => {
    render(<PageHeader title="Matches" description="Fixtures and results" back={{ href: '/', label: 'Home' }} action={<Button>Add</Button>} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Matches' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(screen.getByText('Fixtures and results')).toBeInTheDocument()
  })
  it('empty state: one sentence and one action', () => {
    render(<EmptyState action={<Button>Add a fixture</Button>}>No matches yet.</EmptyState>)
    expect(screen.getByText('No matches yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add a fixture' })).toBeInTheDocument()
  })
  it('icons are hidden from screen readers unless labelled', () => {
    const { container } = render(<><Icon name="bell" /><Icon name="share" label="Share" /></>)
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('img', { name: 'Share' })).toBeInTheDocument()
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(20)
  })
})

describe('Fields', () => {
  it('inputs and selects have a visible label and an error line tied to them', () => {
    render(<>
      <Input label="Email" error="Enter an email address" />
      <Select label="Team" hint="Pick one" options={[{ value: '', label: 'All teams' }, { value: 't1', label: 'First XI' }]} />
      <Checkbox label="Free hit after a no-ball" defaultChecked />
    </>)
    const email = screen.getByLabelText('Email')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('Enter an email address')
    expect(screen.getByLabelText('Team')).toHaveAccessibleDescription('Pick one')
    expect(screen.getByRole('checkbox', { name: 'Free hit after a no-ball' })).toBeChecked()
  })
})

describe('Segmented', () => {
  function Host() {
    const [v, setV] = useState('upcoming')
    return <Segmented label="Show" value={v} onChange={setV} options={[{ value: 'upcoming', label: 'Upcoming', count: 1 }, { value: 'results', label: 'Results', count: 39 }]} />
  }
  it('is a radio group with one Tab stop; arrows move the choice', () => {
    render(<Host />)
    const up = screen.getByRole('radio', { name: 'Upcoming 1' })
    const res = screen.getByRole('radio', { name: 'Results 39' })
    expect(up).toHaveAttribute('aria-checked', 'true')
    expect(up).toHaveAttribute('tabindex', '0')
    expect(res).toHaveAttribute('tabindex', '-1')
    fireEvent.keyDown(up, { key: 'ArrowRight' })
    expect(res).toHaveAttribute('aria-checked', 'true')
    expect(res).toHaveFocus()
  })
})

describe('FilterBar', () => {
  it('keeps the view and selects in the URL; the default view and empty selects leave no parameter', () => {
    nav.params = new URLSearchParams('team=t1')
    render(<FilterBar view={{ label: 'Show', fallback: 'upcoming', options: [{ value: 'upcoming', label: 'Upcoming' }, { value: 'results', label: 'Results' }] }}
      selects={[{ param: 'team', label: 'Team', options: [{ value: '', label: 'All teams' }, { value: 't1', label: 'First XI' }] }]} />)
    expect(screen.getByLabelText('Team')).toHaveValue('t1')
    fireEvent.click(screen.getByRole('radio', { name: 'Results' }))
    expect(nav.replace).toHaveBeenLastCalledWith('/matches?team=t1&view=results', { scroll: false })
    fireEvent.change(screen.getByLabelText('Team'), { target: { value: '' } })
    expect(nav.replace).toHaveBeenLastCalledWith('/matches', { scroll: false })
  })
  it('withParam keeps other parameters', () => {
    expect(withParam('/stats', new URLSearchParams('season=s1'), 'view', 'records')).toBe('/stats?season=s1&view=records')
    expect(withParam('/stats', new URLSearchParams('view=records'), 'view', '')).toBe('/stats')
  })
})

describe('Menu', () => {
  it('opens on the button, focuses the first action, closes on Escape and returns focus', () => {
    const onDelete = vi.fn()
    render(<Menu label="Actions for Main Oval" actions={[{ label: 'Edit', href: '/admin/grounds/1' }, { label: 'Delete', onSelect: onDelete, tone: 'danger' }]} />)
    const button = screen.getByRole('button', { name: 'Actions for Main Oval' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull()
    expect(button).toHaveFocus()
    fireEvent.click(button)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onDelete).toHaveBeenCalledOnce()
  })
})

describe('ListRow', () => {
  it('a linked row: title, one detail line, badge, chevron', () => {
    render(<ListGroup heading="Results"><ListRow title="BCC v Kempton Park CC" detail="22 Nov · Dev League" badge={<Badge tone="good">Won</Badge>} href="/matches/1" leading={<Avatar name="Pat Player" />} /></ListGroup>)
    expect(screen.getByRole('heading', { name: 'Results' })).toBeInTheDocument()
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', '/matches/1')
    expect(link).toHaveTextContent('BCC v Kempton Park CC')
    expect(link).toHaveTextContent('22 Nov · Dev League')
    expect(link).toHaveTextContent('PP')
  })
  it('row actions go into a menu', () => {
    render(<ListGroup label="Grounds"><ListRow title="Main Oval" actions={[{ label: 'Delete', onSelect: () => {} }]} actionsLabel="Actions for Main Oval" /></ListGroup>)
    expect(screen.getByRole('button', { name: 'Actions for Main Oval' })).toBeInTheDocument()
  })
})

describe('DataTable', () => {
  const rows = [{ id: '1', name: 'Main Oval', place: 'Bedfordview' }]
  const props = {
    label: 'Grounds', rows, rowKey: (r: typeof rows[number]) => r.id, title: (r: typeof rows[number]) => r.name,
    detail: (r: typeof rows[number]) => r.place,
    columns: [{ key: 'name', header: 'Name', cell: (r: typeof rows[number]) => r.name }, { key: 'place', header: 'Location', cell: (r: typeof rows[number]) => r.place }],
    actions: () => [{ label: 'Delete', onSelect: () => {} }],
  }
  afterEach(() => setPhone(false))
  it('a table on wide screens, with an actions menu per row', () => {
    setPhone(false)
    render(<DataTable {...props} />)
    expect(screen.getByRole('table', { name: 'Grounds' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Location' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Actions for Main Oval' })).toBeInTheDocument()
  })
  it('list rows on a phone, actions still in the menu', () => {
    setPhone(true)
    render(<DataTable {...props} />)
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByRole('listitem')).toHaveTextContent('Main OvalBedfordview')
    expect(screen.getByRole('button', { name: 'Actions for Main Oval' })).toBeInTheDocument()
  })
})

describe('StatTile', () => {
  it('a number, a plain label, and the cricket term on demand', () => {
    render(<StatTile value="34.5" label="runs per dismissal" term="Batting average (Avg)" />)
    expect(screen.getByText('34.5')).toBeInTheDocument()
    const tip = screen.getByRole('button', { name: 'About runs per dismissal' })
    expect(tip).toHaveAccessibleDescription('Batting average (Avg)')
    fireEvent.click(tip)
    expect(tip).toHaveAttribute('aria-expanded', 'true')
  })
})

describe('Tabs', () => {
  const tabs = [{ id: 'summary', label: 'Summary' }, { id: 'scorecard', label: 'Scorecard' }, { id: 'analysis', label: 'Analysis' }]
  it('tablist roles, the chosen tab from the URL, arrow keys and Home/End', () => {
    nav.params = new URLSearchParams('tab=scorecard')
    render(<Tabs label="Match" tabs={tabs}>{(t) => <p>Panel {t}</p>}</Tabs>)
    const sc = screen.getByRole('tab', { name: 'Scorecard' })
    expect(sc).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: 'Scorecard' })).toHaveTextContent('Panel scorecard')
    fireEvent.keyDown(sc, { key: 'ArrowRight' })
    expect(nav.replace).toHaveBeenLastCalledWith('/matches?tab=analysis', { scroll: false })
    fireEvent.keyDown(sc, { key: 'Home' })
    expect(nav.replace).toHaveBeenLastCalledWith('/matches', { scroll: false })
  })
  it('an unknown tab falls back to the first', () => {
    nav.params = new URLSearchParams('tab=nope')
    render(<Tabs label="Match" tabs={tabs}>{(t) => <p>Panel {t}</p>}</Tabs>)
    expect(screen.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('Sheet', () => {
  it('a labelled modal: Escape and Cancel close it', () => {
    const onClose = vi.fn()
    render(<Sheet title="Wicket" subtitle="Bowler: Adams" onClose={onClose}><button>Bowled</button></Sheet>)
    const dialog = screen.getByRole('dialog', { name: 'Wicket' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
  it('a step that cannot be cancelled: no Cancel, Escape does nothing, the note says why', () => {
    render(<Sheet title="Next batter" lockedNote="Choose who comes in, or undo the wicket."><button>Botha</button></Sheet>)
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.getByRole('dialog', { name: 'Next batter' })).toBeInTheDocument()
    expect(screen.getByText('Choose who comes in, or undo the wicket.')).toBeInTheDocument()
  })
})

describe('Toast', () => {
  function Host({ onRedo }: { onRedo: () => void }) {
    const show = useToast()
    return <button onClick={() => show('Undid 4 runs', { action: { label: 'Redo', onClick: onRedo } })}>Undo</button>
  }
  it('says it in a polite live region, offers its action, then goes', () => {
    vi.useFakeTimers()
    try {
      const onRedo = vi.fn()
      render(<ToastProvider><Host onRedo={onRedo} /></ToastProvider>)
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      const region = screen.getByRole('status')
      expect(region).toHaveAttribute('aria-live', 'polite')
      expect(region).toHaveTextContent('Undid 4 runs')
      act(() => { vi.advanceTimersByTime(5000) })
      expect(region).not.toHaveTextContent('Undid 4 runs')
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      fireEvent.click(screen.getByRole('button', { name: 'Redo' }))
      expect(onRedo).toHaveBeenCalledOnce()
      expect(region).toBeEmptyDOMElement()
    } finally {
      vi.useRealTimers()
    }
  })
})
