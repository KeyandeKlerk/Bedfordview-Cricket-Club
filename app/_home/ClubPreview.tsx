import Link from 'next/link'
import type { Product } from '@/lib/db/commerce'
import type { Article } from '@/lib/db/content'
import { formatMoney } from '@/lib/shop'
import { formatWhen } from '@/lib/share/text'

type Item = { id: string; href: string; title: string; meta: string }

function List({ title, href, more, items }: { title: string; href: string; more: string; items: Item[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <div className="preview-col-header">
        <div className="preview-col-title">{title}</div>
        <Link href={href} className="preview-col-link">{more} →</Link>
      </div>
      <div className="preview-card-list">
        {items.map(i => (
          <Link key={i.id} href={i.href} className="match-row">
            <div className="match-row-accent" />
            <div className="match-row-body">
              <div>
                <div className="match-vs">{i.title}</div>
                {i.meta && <div className="match-meta">{i.meta}</div>}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}

/** The home page of a club without fixtures: what it sells and its news. Shows nothing while both are empty. */
export default function ClubPreview({ products, articles, shopLabel, currency, timezone }: {
  products: Product[]
  articles: Article[]
  shopLabel: string
  currency: string
  timezone?: string
}) {
  if (products.length === 0 && articles.length === 0) return null
  return (
    <section className="preview-section">
      <div className="container">
        <div className="preview-grid">
          <List title={shopLabel} href={products.some(p => p.category !== 'membership') ? '/club/shop' : '/club/membership'} more="See all" items={products.map(p => ({
            id: p.id, href: p.category === 'membership' ? '/club/membership' : '/club/shop', title: p.name, meta: formatMoney(p.price_cents, currency),
          }))} />
          <List title="News" href="/news" more="All news" items={articles.map(a => ({
            id: a.id, href: `/news/${a.slug}`, title: a.title, meta: a.published_at ? formatWhen(a.published_at, timezone).date : '',
          }))} />
        </div>
      </div>
    </section>
  )
}
