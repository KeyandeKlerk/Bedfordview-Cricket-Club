import NewsViewSwitch from './_views/NewsViewSwitch'
import PhotosContent from './_views/PhotosContent'
import Link from 'next/link'
import Image from 'next/image'
import { createServerDb } from '@/lib/supabase/server'
import { articleCoverUrl, listArticles } from '@/lib/db/content'
import { categoryLabel } from '@/lib/content/categories'
import { deriveExcerpt } from '@/lib/content/excerpt'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import s from './news.module.css'
import { getWords } from '@/lib/wording-server'

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })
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
    <div className="page">
      <div className="container" style={{ paddingBottom: 80 }}>
        <PageHeader title="News" description={`${w.Org} news, match reports and announcements.`} />
        <NewsViewSwitch category />
        {articles.length === 0 ? (
          <EmptyState icon="info">{category ? 'No stories in this category yet.' : 'No stories published yet.'}</EmptyState>
        ) : (
          <div className={s.grid}>
            {articles.map((a) => {
              const excerptText = resolveExcerpt(a.excerpt, a.content_html)
              return (
                <Link key={a.id} href={`/news/${a.slug}`} className={s.card}>
                  {a.coverUrl && (
                    <Image src={a.coverUrl} alt={a.cover_image_alt?.trim() ?? ''} width={640} height={360} className={s.cover} />
                  )}
                  <span className={s.body}>
                    <span className={s.kicker}>{categoryLabel(a.category)} · {formatDate(a.published_at ?? a.created_at)}</span>
                    <span className={s.title}>{a.title}</span>
                    {excerptText && <span className={s.excerpt}>{excerptText}</span>}
                  </span>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
