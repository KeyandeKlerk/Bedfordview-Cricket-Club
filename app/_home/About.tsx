import { moduleOn, type EnabledModules, type ModuleKey } from '@/lib/modules'

type Card = { icon: string; label: string; text: string; module?: ModuleKey }

/** What visitors find on this site, from the parts the club has. */
export function aboutCards(enabled: EnabledModules): Card[] {
  const cards: Card[] = [
    { icon: '📅', label: 'Fixtures', text: 'See who we play next, where and when.', module: 'matches' },
    { icon: '🏆', label: 'Results', text: moduleOn(enabled, 'scoring') ? 'Full scorecards and reports from every completed match.' : 'How every completed match ended.', module: 'matches' },
    { icon: '🏏', label: 'Live scores', text: 'Follow matches ball by ball as they happen.', module: 'scoring' },
    { icon: '🎟️', label: 'Membership', text: 'Join or renew online.', module: 'memberships' },
    { icon: '🛒', label: 'Shop', text: 'Order kit and pay by bank transfer.', module: 'shop' },
    { icon: '📰', label: 'News', text: 'Read our latest news.', module: 'media' },
    { icon: '✉️', label: 'Contact', text: 'Ask us anything.' },
  ]
  return cards.filter(c => moduleOn(enabled, c.module)).slice(0, 3)
}

export default function About({ clubName, clubShort, enabled, school = false }: { clubName: string; clubShort: string; enabled: EnabledModules; school?: boolean }) {
  const follow = !moduleOn(enabled, 'matches') ? 'Find out what is on, and get involved.'
    : moduleOn(enabled, 'scoring') ? 'Follow every match live, browse the stats, and get involved.' : 'See when we play, how we did, and get involved.'
  return (
    <section className="section about-section">
      <div className="container">
        <div className="section-label">About {clubShort}</div>
        <h2>More Than Just Cricket</h2>
        <p className="about-lead">
          {school ? `Cricket at ${clubName}: we play hard, win together, and welcome` : `${clubName} is a competitive cricket club that plays hard, wins together, and welcomes`} anyone who shares a passion for the game. {follow}
        </p>
        <div className="grid-3" style={{ marginTop: 40 }}>
          {aboutCards(enabled).map(c => (
            <div key={c.label} className="card about-card">
              <div className="about-card-icon">{c.icon}</div>
              <div className="about-card-label">{c.label}</div>
              <div className="about-card-text">{c.text}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
