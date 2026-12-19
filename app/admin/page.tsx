import Link from 'next/link'
import { loadToday, type Tone } from './_lib/loadToday'
import PageHeader from '@/components/ui/PageHeader'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Icon from '@/components/ui/Icon'
import { competitionLabel } from '@/lib/cricket/match-label'
import s from './_components/today.module.css'

export const dynamic = 'force-dynamic'

const TONE_LABEL: Record<Tone, string> = { bad: 'Urgent', warn: 'Soon', info: 'To do' }

/** Admin Today (redesign §4.4): the next match and its three steps, then what needs attention. */
export default async function AdminToday() {
  const t = await loadToday()
  const n = t.next
  const m = n?.match
  const when = m ? new Date(m.match_date).toLocaleString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: t.tz }) : ''

  return (
    <div className="page">
      <div className="container" style={{ paddingBottom: 80, maxWidth: 880 }}>
        <PageHeader title="Today" />

        {m && n && (
          <Card as="section" className={s.next}>
            <h2 className={s.h2}>Next match</h2>
            <p className={s.matchTitle}>{m.team?.name ?? t.settings.short_name} vs {m.opponent?.canonical_name ?? 'TBC'}</p>
            <p className={s.matchMeta}>{[when, m.ground?.name, competitionLabel(m)].filter(Boolean).join(' · ')}</p>
            <ol className={s.steps}>
              {t.teamOn && t.isCoach && (
                <li className={s.step}>
                  <span className={s.stepNo} aria-hidden="true">1</span>
                  <div className={s.stepBody}>
                    <span className={s.stepTitle}>Availability</span>
                    {n.counts ? (
                      <span className={s.stepDetail}>
                        {n.counts.yes} yes · {n.counts.maybe} maybe · {n.counts.no} no{n.counts.none != null ? ` · ${n.counts.none} no answer` : ''}
                      </span>
                    ) : <span className={s.stepDetail}>Not asked yet</span>}
                  </div>
                  <Button href={n.windowId ? `/admin/availability/${n.windowId}` : '/admin/availability'} variant="quiet">{n.windowId ? 'See answers' : 'Ask'}</Button>
                </li>
              )}
              {t.isCoach && (
                <li className={s.step}>
                  <span className={s.stepNo} aria-hidden="true">{t.teamOn ? 2 : 1}</span>
                  <div className={s.stepBody}>
                    <span className={s.stepTitle}>Select XI</span>
                    <span className={s.stepDetail}>{n.picked ? `${n.picked} picked` : 'Not picked yet'}</span>
                  </div>
                  <Button href={`/admin/matches/${m.id}/select`} variant={n.picked ? 'quiet' : 'primary'}>{n.picked ? 'Change' : 'Select XI'}</Button>
                </li>
              )}
              {t.isScorer && t.scoringOn && (
                <li className={s.step}>
                  <span className={s.stepNo} aria-hidden="true">{(t.teamOn && t.isCoach ? 1 : 0) + (t.isCoach ? 1 : 0) + 1}</span>
                  <div className={s.stepBody}>
                    <span className={s.stepTitle}>Score on the day</span>
                    <span className={s.stepDetail}>{n.isMatchDay ? 'Today' : 'Opens on match day'}</span>
                  </div>
                  <Button href={`/admin/matches/${m.id}/score`} variant="secondary">Open scorer</Button>
                </li>
              )}
            </ol>
          </Card>
        )}

        <section aria-label="Needs attention" className={s.section}>
          <h2 className={s.h2}>Needs attention</h2>
          {t.items.length === 0 ? (
            <p className={s.clear}><Icon name="check" size={20} /> All clear</p>
          ) : (
            <ul className={s.list}>
              {t.items.map((i) => (
                <li key={i.key}>
                  <Link href={i.href} className={s.row} data-testid={i.testId}>
                    <span className={`${s.dot} ${s[i.tone]}`} aria-hidden="true" />
                    <span className={s.rowText}><span className={s.rowTitle}>{i.title}</span><span className={s.rowDetail}>{i.detail}</span></span>
                    <Badge tone={i.tone === 'info' ? 'info' : i.tone}>{TONE_LABEL[i.tone]}</Badge>
                    <Icon name="chevron-right" size={20} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
