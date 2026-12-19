import Image from 'next/image'
import Link from 'next/link'
import { footerLinks } from '@/lib/nav-links'
import { SOCIAL_KEYS, SOCIAL_LABELS, socialLinksToForm } from '@/lib/club/social-links'
import { getEnabledModules } from '@/lib/modules-server'
import { moduleOn, SELLING } from '@/lib/modules'
import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings, listSeasons } from '@/lib/db/club'
import { listFixtures, listLiveMatches, listResults, type LiveMatch, type MatchWithRefs } from '@/lib/db/cricket'
import { listProducts, type Product } from '@/lib/db/commerce'
import { listArticles, type Article } from '@/lib/db/content'
import { seasonBatting, seasonBowling } from '@/lib/db/stats'
import { calendarPath } from '@/lib/calendar/events'
import { matchLabel } from '@/lib/cricket/match-label'
import { dayText, fixtureTitle, liveScoreLine, matchOutcome, whenText } from '@/lib/matches-list'
import { lowestPrice, seasonRecord } from '@/lib/home'
import { formatMoney } from '@/lib/shop'
import { getWords } from '@/lib/wording-server'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import StatTile from '@/components/ui/StatTile'
import { ListGroup, ListRow } from '@/components/ui/ListRow'
import s from './_home/home.module.css'

type Leader = { name: string; playerId: string | null; value: string }

/** Redesign §5.1: a compact hero, then the next (or live) match, the season, results, leaders, news and membership. */
export default async function HomePage() {
  const w = await getWords()
  const db = await createServerDb()
  const [config, enabled] = await Promise.all([getClubSettings(db).catch(() => null), getEnabledModules()])
  const matchesOn = moduleOn(enabled, 'matches')
  const scoringOn = moduleOn(enabled, 'scoring')
  const mediaOn = moduleOn(enabled, 'media')
  const membershipsOn = moduleOn(enabled, 'memberships')
  const shopOn = moduleOn(enabled, 'shop')
  const clubName = config?.name ?? 'Cricket Club'
  const clubShort = config?.short_name ?? 'CC'
  const tz = config?.timezone ?? undefined
  const currency = config?.currency ?? 'ZAR'

  let next: MatchWithRefs | null = null
  let live: LiveMatch | null = null
  let results: MatchWithRefs[] = []
  let seasonName: string | null = null
  let record: ReturnType<typeof seasonRecord> | null = null
  let leaders: { runs: Leader | null; wickets: Leader | null } = { runs: null, wickets: null }

  if (matchesOn) {
    try {
      const [fixtures, recent, seasons, liveNow] = await Promise.all([
        listFixtures(db, { from: new Date().toISOString().slice(0, 10) }),
        listResults(db),
        listSeasons(db),
        scoringOn ? listLiveMatches(db).catch(() => []) : Promise.resolve([]),
      ])
      next = fixtures[0] ?? null
      results = recent.slice(0, 3)
      live = liveNow[0] ?? null
      const season = seasons.find((x) => x.is_active)
      if (season) {
        seasonName = season.name
        record = seasonRecord(await listResults(db, { seasonId: season.id }))
        if (scoringOn) {
          // Senior lists only: a junior's name follows the protection setting on the stats pages, not here.
          const [bat, bowl] = await Promise.all([
            seasonBatting(db, { seasonId: season.id }).catch(() => []),
            seasonBowling(db, { seasonId: season.id }).catch(() => []),
          ])
          const b = bat.find((r) => r.team_category === 'senior' && (r.total_runs ?? 0) > 0)
          const o = bowl.find((r) => r.team_category === 'senior' && (r.wickets ?? 0) > 0)
          leaders = {
            runs: b ? { name: b.player_name ?? 'Player', playerId: b.player_id, value: `${b.total_runs} runs in ${b.innings} innings` } : null,
            wickets: o ? { name: o.player_name ?? 'Player', playerId: o.player_id, value: `${o.wickets} ${o.wickets === 1 ? 'wicket' : 'wickets'} in ${o.matches} ${o.matches === 1 ? 'match' : 'matches'}` } : null,
          }
        }
      }
    } catch {
      // the rest of the page still shows
    }
  }

  const [articles, memberships] = await Promise.all([
    mediaOn ? listArticles(db).then((a) => a.slice(0, 3)).catch((): Article[] => []) : Promise.resolve([] as Article[]),
    membershipsOn ? listProducts(db).then((p) => p.filter((x) => x.category === 'membership')).catch((): Product[] => []) : Promise.resolve([] as Product[]),
  ])
  const fromPrice = lowestPrice(memberships)

  const social = socialLinksToForm(config?.social_links)
  const socialLinks = SOCIAL_KEYS.filter((k) => social[k]).map((k) => ({ key: k, url: social[k], label: SOCIAL_LABELS[k] }))

  const join = membershipsOn ? { href: '/club/membership', label: `Join the ${w.org}` } : { href: '/register', label: w.join }
  const second = matchesOn ? { href: '/matches', label: 'See all matches' }
    : moduleOn(enabled, SELLING) ? { href: shopOn ? '/club/shop' : '/club/membership', label: shopOn ? 'Visit the shop' : 'See memberships' }
    : { href: '/club/contact', label: 'Contact us' }

  return (
    <>
      <main className={s.page}>
        <section className={s.hero}>
          {config?.logo_url
            ? <Image src={config.logo_url} alt="" width={72} height={72} className={s.crest} priority />
            : <span className={`${s.crestText}${clubShort.length > 3 ? ` ${s.crestLong}` : ''}`} aria-hidden="true">{clubShort}</span>}
          <div className={s.heroText}>
            <h1 className={s.title}>{clubName}</h1>
            <p className={s.lead}>
              {!matchesOn ? `News, membership and everything happening at ${clubName}.`
                : scoringOn ? `Fixtures, results, stats and live scores from ${clubName}.`
                : `Fixtures, results and everything happening at ${clubName}.`}
            </p>
            <div className={s.actions}>
              <Button href={join.href} variant="primary" size="lg">{join.label}</Button>
              <Button href={second.href} variant="secondary" size="lg">{second.label}</Button>
            </div>
          </div>
        </section>

        {live ? (
          <Card as="section" className={s.feature}>
            <div className={s.kicker}><Badge tone="live" /> {matchLabel(live.match)}</div>
            <h2 className={s.featureTitle}>{fixtureTitle(live.match, clubShort)}</h2>
            <p className={s.featureLine} data-testid="home-live-score">
              {liveScoreLine(live.match, live.innings, live.inningsRows, clubShort) ?? (live.match.status === 'innings_break' ? 'Innings break' : 'About to start')}
            </p>
            <div className={s.actions}><Button href={`/matches/${live.match.id}`} variant="primary">Follow live</Button></div>
          </Card>
        ) : next ? (
          <Card as="section" className={s.feature}>
            <div className={s.kicker}>Next match · {matchLabel(next)}</div>
            <h2 className={s.featureTitle}>{fixtureTitle(next, clubShort)}</h2>
            <p className={s.featureLine}>{[whenText(next.match_date, tz), next.ground?.name].filter(Boolean).join(' · ')}</p>
            <div className={s.actions}>
              <Button href={`/matches/${next.id}`} variant="primary">Match details</Button>
              <a href={calendarPath({ matchId: next.id })} download className={s.textLink}>Add to calendar</a>
            </div>
          </Card>
        ) : null}

        {record && record.played > 0 && (
          <section aria-labelledby="season-h">
            <h2 id="season-h" className={s.sectionTitle}>This season{seasonName ? ` · ${seasonName}` : ''}</h2>
            <div className={s.tiles}>
              <StatTile value={record.played} label="Played" />
              <StatTile value={record.won} label="Won" />
              <StatTile value={record.lost} label="Lost" />
              <StatTile value={record.winRate === null ? '–' : `${record.winRate}%`} label="Win rate" term="Matches won out of those with a result" />
            </div>
          </section>
        )}

        {results.length > 0 && (
          <section>
            <div className={s.sectionHead}>
              <h2 className={s.sectionTitle}>Latest results</h2>
              <Link href="/matches?view=results" className={s.textLink}>All results</Link>
            </div>
            <ListGroup label="Latest results">
              {results.map((m) => {
                const outcome = matchOutcome(m)
                return (
                  <ListRow key={m.id} href={`/matches/${m.id}`} title={fixtureTitle(m, clubShort)}
                    detail={[dayText(m.match_date, tz), matchLabel(m), m.result_text].filter(Boolean).join(' · ')}
                    badge={outcome ? <Badge tone={outcome.tone}>{outcome.word}</Badge> : undefined} />
                )
              })}
            </ListGroup>
          </section>
        )}

        {(leaders.runs || leaders.wickets) && (
          <section>
            <div className={s.sectionHead}>
              <h2 className={s.sectionTitle}>Leading the way</h2>
              <Link href="/stats" className={s.textLink}>All stats</Link>
            </div>
            <ListGroup label="Leading the way">
              {leaders.runs && <ListRow title={leaders.runs.name} detail={`Most runs · ${leaders.runs.value}`} href={leaders.runs.playerId ? `/players/${leaders.runs.playerId}` : undefined} />}
              {leaders.wickets && <ListRow title={leaders.wickets.name} detail={`Most wickets · ${leaders.wickets.value}`} href={leaders.wickets.playerId ? `/players/${leaders.wickets.playerId}` : undefined} />}
            </ListGroup>
          </section>
        )}

        {articles.length > 0 && (
          <section>
            <div className={s.sectionHead}>
              <h2 className={s.sectionTitle}>News</h2>
              <Link href="/news" className={s.textLink}>All news</Link>
            </div>
            <div className={s.news}>
              {articles.map((a) => (
                <Link key={a.id} href={`/news/${a.slug}`} className={s.story}>
                  <span className={s.storyDate}>{a.published_at ? dayText(a.published_at, tz) : ''}</span>
                  <span className={s.storyTitle}>{a.title}</span>
                  {a.excerpt && <span className={s.storyExcerpt}>{a.excerpt}</span>}
                </Link>
              ))}
            </div>
          </section>
        )}

        {fromPrice !== null && (
          <Card as="section" className={s.band}>
            <div>
              <h2 className={s.sectionTitle}>Join the {w.org}</h2>
              <p className={s.featureLine}>
                {memberships.length === 1 ? `${memberships[0].name}: ${formatMoney(fromPrice, currency)}` : `Memberships from ${formatMoney(fromPrice, currency)}`}
              </p>
            </div>
            <Button href="/club/membership">See memberships</Button>
          </Card>
        )}
      </main>

      <footer className={s.footer}>
        <div className={s.footerInner}>
          <div className={s.footerName}>{clubName}</div>
          <ul className={s.footerLinks}>
            {footerLinks(enabled, w).map((l) => <li key={l.href}><Link href={l.href}>{l.label}</Link></li>)}
          </ul>
          {socialLinks.length > 0 && (
            <ul className={s.footerLinks} aria-label="Follow us">
              {socialLinks.map((l) => <li key={l.key}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a></li>)}
            </ul>
          )}
          <div className={s.footerCopy}>© {new Date().getFullYear()} {clubName}</div>
        </div>
      </footer>
    </>
  )
}
