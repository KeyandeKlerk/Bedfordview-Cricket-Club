import NewsViewSwitch from './_views/NewsViewSwitch'
import PhotosContent from './_views/PhotosContent'
import Link from 'next/link'
import Image from 'next/image'
import { createServerDb } from '@/lib/supabase/server'
import { articleCoverUrl, listArticles } from '@/lib/db/content'
import { categoryLabel } from '@/lib/content/categories'
import { deriveExcerpt } from '@/lib/content/excerpt'
import CategoryFilter from './CategoryFilter'
import { getWords } from '@/lib/wording-server'

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-ZA', {
    day: 'numeric', month: 'long', year: 'numeric',
  })
}

export function resolveExcerpt(excerpt: string | null, content: string): string {
  return excerpt?.trim() || deriveExcerpt(content)
}

export default async function NewsPage({ searchParams }: { searchParams: Promise<{ category?: string; view?: string }> }) {
  const w = await getWords()
  const { category, view } = await searchParams
  const viewSwitch = <NewsViewSwitch />
  if (view === 'photos') return <PhotosContent viewSwitch={viewSwitch} />
  const db = await createServerDb()
  const articles = (await listArticles(db, { category }).catch(() => [])).map(a => ({
    ...a,
    coverUrl: articleCoverUrl(db, a.cover_image_path),
  }))

  return (
    <>
      <style>{`
        .news-page { padding-top: var(--nav-h); min-height: 100vh; padding-bottom: 80px; max-width: 100vw; overflow-x: hidden; }
        .news-hero {
          background: linear-gradient(180deg, rgb(var(--c-bg-deep)) 0%, rgb(var(--c-bg)) 100%);
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.15);
          padding: 44px 0 36px;
          margin-bottom: 40px;
        }
        .news-hero-title {
          font-family: 'Syne', sans-serif;
          font-size: clamp(28px, 5vw, 48px);
          font-weight: 800; color: rgb(var(--c-ink-strong));
          letter-spacing: -0.02em; margin: 0 0 10px; line-height: 1.1;
        }
        .news-hero-sub {
          font-family: 'Outfit', sans-serif;
          font-size: 15px; color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
        }
        .articles-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 16px;
        }
        @media (min-width: 600px) {
          .articles-grid {
            grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
            gap: 20px;
          }
        }
        .article-card {
          background: rgb(var(--c-card) / 0.7);
          border: 1px solid rgb(var(--c-blue-mid) / 0.14);
          border-radius: 14px;
          overflow: hidden;
          transition: border-color 0.2s, transform 0.2s;
          text-decoration: none;
          display: block;
        }
        .article-card:hover {
          border-color: rgb(var(--c-blue-mid) / 0.35);
          transform: translateY(-2px);
        }
        .article-card-image { overflow: hidden; }
        .category-filter {
          margin-top: 16px;
          background: rgb(var(--c-surface) / 0.6);
          border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          border-radius: 8px; padding: 8px 14px;
          color: rgb(var(--c-ink)); font-family: 'Outfit', sans-serif; font-size: 13px;
        }
        .category-filter option { background: rgb(var(--c-bg)); }
        .article-card-body { padding: 22px; }
        .article-card-date {
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
          margin-bottom: 10px;
        }
        .article-card-title {
          font-family: 'Syne', sans-serif;
          font-size: 18px; font-weight: 800;
          color: rgb(var(--c-ink)); letter-spacing: -0.01em;
          margin-bottom: 10px; line-height: 1.3;
        }
        .article-card-excerpt {
          font-family: 'Outfit', sans-serif;
          font-size: 13px; color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)));
          line-height: 1.65;
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .article-card-footer {
          padding: 14px 22px;
          border-top: 1px solid rgb(var(--c-blue-mid) / 0.08);
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 700;
          color: rgb(var(--c-sky)); letter-spacing: 0.05em;
        }
        .empty-state {
          text-align: center; padding: 80px 0;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
          font-family: 'Outfit', sans-serif; font-size: 15px;
        }
      `}</style>

      <div className="news-page">
        <div className="news-hero">
          <div className="container">
            <h1 className="news-hero-title">News &amp; Reports</h1>
            <div className="news-hero-sub">{w.Org} updates, match reports and announcements</div>
            <CategoryFilter />
          </div>
        </div>

        <div className="container">
          {viewSwitch}
          {articles.length === 0 ? (
            <div className="empty-state">No articles published yet.</div>
          ) : (
            <div className="articles-grid">
              {articles.map((a) => {
                const excerptText = resolveExcerpt(a.excerpt, a.content_html)
                return (
                  <Link key={a.id} href={`/news/${a.slug}`} className="article-card">
                    {a.coverUrl && (
                      <div className="article-card-image">
                        <Image
                          src={a.coverUrl}
                          alt={a.title}
                          width={400}
                          height={220}
                          style={{ width: '100%', height: 180, objectFit: 'cover' }}
                        />
                      </div>
                    )}
                    <div className="article-card-body">
                      <div className="article-card-date">
                        {formatDate(a.published_at ?? a.created_at)} &nbsp;·&nbsp; {categoryLabel(a.category)}
                      </div>
                      <div className="article-card-title">{a.title}</div>
                      {excerptText && <div className="article-card-excerpt">{excerptText}</div>}
                    </div>
                    <div className="article-card-footer">Read more →</div>
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
