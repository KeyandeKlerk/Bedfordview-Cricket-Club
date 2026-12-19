import Link from 'next/link'
import Icon from '@/components/ui/Icon'
import s from './match-header.module.css'

type Team = { name: string; score: string | null; batting?: boolean }

/**
 * The header card of the match page (redesign §5.3): date · competition · ground, both teams (home first) with their
 * scores, the status line (result with its badge, Live, or Upcoming) and the page's actions. Same on every state.
 */
export default function MatchHeader({ kicker, home, away, status, actions, titleTestId }: {
  kicker: string
  home: Team
  away: Team
  status?: React.ReactNode
  actions?: React.ReactNode
  titleTestId?: string
}) {
  return (
    <header className={s.wrap}>
      <Link href="/matches" className={s.back}><Icon name="chevron-left" size={16} /> Matches</Link>
      <div className={s.card}>
        <div className={s.kicker}>{kicker}</div>
        <h1 className={s.title} data-testid={titleTestId}>
          {[home, away].map((t, i) => (
            <span key={i} className={`${s.team}${t.batting ? ` ${s.batting}` : ''}`}>
              <span className={s.name}>{t.name}</span>
              <span className={s.score}>{t.score ?? ''}</span>
              {i === 0 && <span className={s.srOnly}> v </span>}
            </span>
          ))}
        </h1>
        {status && <div className={s.status}>{status}</div>}
        {actions && <div className={`${s.actions} no-print`}>{actions}</div>}
      </div>
    </header>
  )
}
