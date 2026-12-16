import Link from 'next/link'
import Image from 'next/image'
import { categoryLabel } from '@/lib/content/categories'

type ArticleViewProps = {
  title: string
  category: string | null
  dateLabel: string
  featuredImageUrl: string | null
  featuredImageAlt: string | null
  bodyHtml: string
  matchId: string | null
}

export default function ArticleView({
  title,
  category,
  dateLabel,
  featuredImageUrl,
  featuredImageAlt,
  bodyHtml,
  matchId,
}: ArticleViewProps) {
  return (
    <>
      <style>{`
        .article-page { padding-top: var(--nav-h); min-height: 100vh; padding-bottom: 80px; max-width: 100vw; overflow-x: hidden; }
        .article-hero {
          background: linear-gradient(180deg, rgb(var(--c-bg-deep)) 0%, rgb(var(--c-bg)) 100%);
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.15);
          padding: 44px 0 36px;
          margin-bottom: 40px;
        }
        .article-breadcrumb {
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 600;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
          margin-bottom: 14px;
          display: flex; align-items: center; gap: 8px;
        }
        .article-breadcrumb a { color: rgb(var(--c-blue-bright)); text-decoration: none; }
        .article-breadcrumb a:hover { color: rgb(var(--c-ink-soft)); }
        .article-category-badge {
          display: inline-block; margin-bottom: 10px;
          font-size: 10px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase;
          padding: 3px 9px; border-radius: 5px;
          background: rgb(var(--c-sky) / 0.12); color: rgb(var(--c-sky));
          border: 1px solid rgb(var(--c-sky) / 0.25);
        }
        .article-featured-image { margin-bottom: 32px; overflow: hidden; border-radius: 12px; }
        .article-date {
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 600;
          letter-spacing: 0.12em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
          margin-bottom: 12px;
        }
        .article-headline {
          font-family: 'Syne', sans-serif;
          font-size: clamp(26px, 4vw, 44px);
          font-weight: 800; color: rgb(var(--c-ink-strong));
          letter-spacing: -0.02em; line-height: 1.15;
          margin-bottom: 12px;
        }
        .article-body {
          max-width: 680px;
          font-family: 'Outfit', sans-serif;
          font-size: 16px; line-height: 1.8;
          color: rgb(var(--c-ink-soft) / calc(0.8 * var(--ink-k)));
        }
        .article-body p { margin: 0 0 1.4em 0; }
        .article-body h1, .article-body h2, .article-body h3 {
          font-family: 'Syne', sans-serif;
          color: rgb(var(--c-ink)); letter-spacing: -0.01em;
          margin: 1.8em 0 0.6em;
        }
        .article-body h2 { font-size: 22px; font-weight: 800; }
        .article-body h3 { font-size: 18px; font-weight: 700; }
        .article-body strong { color: rgb(var(--c-ink)); font-weight: 700; }
        .article-body em { color: rgb(var(--c-ink-soft)); font-style: italic; }
        .article-body img.article-img { max-width: 100%; border-radius: 8px; }
        .article-body img.align-left { float: left; margin: 0 20px 12px 0; max-width: 45%; }
        .article-body img.align-right { float: right; margin: 0 0 12px 20px; max-width: 45%; }
        .article-body img.align-center { display: block; margin: 20px auto; }
        .article-body img.align-full { width: 100%; margin: 20px 0; }
        .article-match-link {
          display: inline-flex; align-items: center; gap: 8px;
          margin-top: 32px;
          padding: 10px 18px; border-radius: 8px;
          background: rgba(37,99,235,0.08);
          border: 1px solid rgb(var(--c-blue-mid) / 0.25);
          color: rgb(var(--c-blue-bright));
          font-family: 'Outfit', sans-serif; font-size: 13px; font-weight: 600;
          text-decoration: none; transition: all 0.15s;
        }
        .article-match-link:hover { background: rgba(37,99,235,0.18); border-color: rgb(var(--c-blue-mid) / 0.45); }
        @media (max-width: 768px) {
          .article-body { font-size: 15px; }
          .article-hero { padding: 32px 0 28px; margin-bottom: 28px; }
        }
      `}</style>

      <div className="article-page">
        <div className="article-hero">
          <div className="container">
            <div className="article-breadcrumb">
              <Link href="/news">News</Link>
              <span>/</span>
              Article
            </div>
            {category && (
              <div className="article-category-badge">{categoryLabel(category)}</div>
            )}
            <div className="article-date">{dateLabel}</div>
            <div className="article-headline">{title}</div>
          </div>
        </div>

        {featuredImageUrl && (
          <div className="container">
            <div className="article-featured-image">
              <Image
                src={featuredImageUrl}
                alt={featuredImageAlt ?? title}
                width={1200}
                height={420}
                style={{ width: '100%', height: 420, objectFit: 'cover', borderRadius: 12 }}
                priority
              />
            </div>
          </div>
        )}

        <div className="container">
          <div
            className="article-body"
            dangerouslySetInnerHTML={{ __html: bodyHtml }}
          />
          {matchId && (
            <Link href={`/results/${matchId}`} className="article-match-link">
              View full scorecard →
            </Link>
          )}
        </div>
      </div>
    </>
  )
}
