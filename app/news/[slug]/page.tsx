import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import { articleCoverUrl, getArticleBySlug } from '@/lib/db/content'
import { sanitizeArticleHtml } from '@/lib/content/sanitize'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import ArticleView from '@/components/ArticleView'
import { resolveExcerpt } from '../page'

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-ZA', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const a = await getArticleBySlug(await createServerDb(), slug).catch(() => null)
  if (!a || !a.published_at || new Date(a.published_at) > new Date()) return {}
  return { title: a.title, description: a.meta_description?.trim() || resolveExcerpt(a.excerpt, a.content_html) }
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const db = await createServerDb()
  const found = await getArticleBySlug(db, slug).catch(() => null)
  // Drafts and future-dated articles are not public (RLS also hides them from non-admins).
  const article = found && found.published_at && new Date(found.published_at) <= new Date() ? found : null
  if (!article) notFound()

  return (
    <div className="page">
    <ArticleView
      title={article.title}
      category={article.category}
      dateLabel={formatDate(article.published_at!)}
      featuredImageUrl={articleCoverUrl(db, article.cover_image_path)}
      featuredImageAlt={article.cover_image_alt?.trim() || article.title}
      bodyHtml={sanitizeArticleHtml(article.content_html)}
      matchId={moduleOn(await getEnabledModules(), 'matches') ? article.match_id : null}
    />
    </div>
  )
}
