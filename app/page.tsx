import Link from 'next/link'
import { footerLinks } from '@/lib/nav-links'
import { SOCIAL_KEYS, SOCIAL_LABELS, socialLinksToForm } from '@/lib/club/social-links'
import { getEnabledModules } from '@/lib/modules-server'
import { moduleOn, SELLING } from '@/lib/modules'
import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings, listSeasons } from '@/lib/db/club'
import { countCompleted, countWins, listFixtures, listResults, type MatchWithRefs } from '@/lib/db/cricket'
import { listProducts, type Product } from '@/lib/db/commerce'
import { listArticles, type Article } from '@/lib/db/content'
import About from './_home/About'
import ClubPreview from './_home/ClubPreview'
import HomeStyles from './_home/HomeStyles'
import MatchPreview, { type Row } from './_home/MatchPreview'
import { getWords } from '@/lib/wording-server'

export default async function HomePage() {
  const w = await getWords()
  const db = await createServerDb()
  const [config, enabled] = await Promise.all([getClubSettings(db).catch(() => null), getEnabledModules()])
  const matchesOn = moduleOn(enabled, 'matches')
  const sellingOn = moduleOn(enabled, SELLING)
  const shopOn = moduleOn(enabled, 'shop')
  const clubName = config?.name ?? 'Cricket Club'
  const clubShort = config?.short_name ?? 'CC'
  const social = socialLinksToForm(config?.social_links)
  const socialLinks = SOCIAL_KEYS.filter(k => social[k]).map(k => ({ key: k, url: social[k], label: SOCIAL_LABELS[k] }))
  let products: Product[] = []
  let articles: Article[] = []
  let upcoming: Row[] = []
  let recent: Row[] = []
  let heroStats = [
    { num: '0', label: 'Wins' },
    { num: '0', label: 'Matches' },
    { num: new Date().getFullYear().toString(), label: 'Season' },
  ]

  const toRow = (m: MatchWithRefs): Row => ({
    id: m.id,
    home_team: m.our_team_side === 'home' ? clubShort : m.opponent?.canonical_name ?? 'Unknown',
    away_team: m.our_team_side === 'away' ? clubShort : m.opponent?.canonical_name ?? 'Unknown',
    date: m.match_date,
    venue: m.ground?.name ?? null,
    overs: m.overs_per_innings,
    result: m.result_text,
  })

  if (matchesOn) {
    try {
      const [u, r, seasons, wins, total] = await Promise.all([
        listFixtures(db),
        listResults(db),
        listSeasons(db),
        countWins(db),
        countCompleted(db),
      ])
      upcoming = u.slice(0, 3).map(toRow)
      recent = r.slice(0, 3).map(toRow)
      heroStats = [
        { num: String(wins), label: 'Wins' },
        { num: String(total), label: 'Matches' },
        { num: seasons.find(s => s.is_active)?.name ?? new Date().getFullYear().toString(), label: 'Season' },
      ]
    } catch (_) {}
  } else {
    ;[products, articles] = await Promise.all([
      // Only what its own module still sells (a membership without memberships is not for sale).
      sellingOn ? listProducts(db).then(p => p.filter(x => moduleOn(enabled, x.category === 'membership' ? 'memberships' : 'shop'))).catch(() => []) : [],
      moduleOn(enabled, 'media') ? listArticles(db).catch(() => []) : [],
    ])
    products = products.slice(0, 3)
    articles = articles.slice(0, 3)
  }

  return (
    <>
      <HomeStyles />

      {/* HERO */}
      <section className="hero">
        <div className="hero-glow-1" />
        <div className="hero-glow-2" />
        <div className="hero-ring" />
        <div className="hero-content">
          <div className="hero-eyebrow fade-up fade-up-1">
            <div className="hero-eyebrow-line" />
            <span className="hero-eyebrow-text">Welcome to the {w.org}</span>
          </div>
          <div className="hero-title fade-up fade-up-1">
            {clubName}
          </div>
          <p className="hero-sub fade-up fade-up-2">
            {!matchesOn ? `News, membership and everything happening at ${clubName}.`
              : moduleOn(enabled, 'scoring') ? `Fixtures, results, stats and live scoring — everything happening at ${clubName}.`
              : `Fixtures, results and everything happening at ${clubName}.`}
          </p>
          <div className="hero-actions fade-up fade-up-3">
            <Link href="/register" className="btn btn-primary">{w.join}</Link>
            {matchesOn ? <Link href="/matches" className="btn btn-ghost">See all matches</Link>
              : sellingOn ? <Link href={shopOn ? '/club/shop' : '/club/membership'} className="btn btn-ghost">{shopOn ? 'Visit the Shop' : 'Memberships'}</Link>
              : <Link href="/club/contact" className="btn btn-ghost">Contact Us</Link>}
          </div>
          {matchesOn && <div className="hero-stats fade-up fade-up-3">
            {heroStats.map(s => (
              <div key={s.label} className="hero-stat">
                <div className="hero-stat-num">{s.num}</div>
                <div className="hero-stat-label">{s.label}</div>
              </div>
            ))}
          </div>}
        </div>
      </section>

      <About clubName={clubName} clubShort={clubShort} enabled={enabled} school={w.type === 'school'} />

      {matchesOn && <MatchPreview upcoming={upcoming} recent={recent} />}
      {!matchesOn && <ClubPreview products={products} articles={articles} shopLabel={shopOn ? 'Shop' : 'Membership'} currency={config?.currency ?? 'ZAR'} timezone={config?.timezone} />}

      {/* JOIN CTA */}
      <section className="cta-section">
        <div className="cta-inner">
          <div className="cta-eyebrow">Get involved</div>
          <div className="cta-title">Ready to Join the Best?</div>
          <p className="cta-sub">Register today and become part of {clubName}.</p>
          <Link href="/register" className="btn btn-primary">
            Register Now
          </Link>
        </div>
      </section>

      {/* FOOTER */}
      <footer>
        <div className="footer-inner">
          <div className="footer-logo">
            <div className="footer-logo-dot" />
            {clubName}
          </div>
          <ul className="footer-links">
            {footerLinks(enabled, w).map(l => (
              <li key={l.href}><Link href={l.href}>{l.label}</Link></li>
            ))}
          </ul>
          {socialLinks.length > 0 && (
            <ul className="footer-links footer-social" aria-label="Follow us">
              {socialLinks.map(l => <li key={l.key}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a></li>)}
            </ul>
          )}
          <div className="footer-copy">© {new Date().getFullYear()} {clubName}. All rights reserved.</div>
        </div>
      </footer>
    </>
  )
}
