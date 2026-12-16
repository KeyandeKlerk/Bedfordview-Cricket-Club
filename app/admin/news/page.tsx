'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { toDbError } from '@/lib/db/errors'
import { deleteArticle as removeArticle, listArticlesAdmin, upsertArticle } from '@/lib/db/content'
import { categoryLabel } from '@/lib/content/categories'

type Article = {
  id: string
  title: string
  slug: string
  published_at: string | null
  created_at: string
  match_id: string | null
  category: string | null
}

export default function AdminNewsPage() {
  const [confirmDialog, confirm] = useConfirm()
  const [articles, setArticles] = useState<Article[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const { readOnly } = useClubStatus()
  const ro = { disabled: readOnly, title: readOnly ? READ_ONLY_HINT : undefined }

  useEffect(() => {
    listArticlesAdmin(createBrowserDb())
      .then(setArticles)
      .catch(e => setError(toDbError(e).message))
      .finally(() => setLoading(false))
  }, [])

  async function deleteArticle(id: string) {
    if (!(await confirm({ message: 'Delete this article? This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return
    try {
      await removeArticle(createBrowserDb(), id)
      setArticles(a => a.filter(x => x.id !== id))
    } catch (e) { setError(toDbError(e).message) }
  }

  async function togglePublish(article: Article) {
    const newVal = article.published_at ? null : new Date().toISOString()
    try {
      await upsertArticle(createBrowserDb(), { id: article.id, published_at: newVal } as Parameters<typeof upsertArticle>[1])
      setArticles(a => a.map(x => x.id === article.id ? { ...x, published_at: newVal } : x))
    } catch (e) { setError(toDbError(e).message) }
  }

  function articleStatus(article: Article): 'draft' | 'scheduled' | 'published' {
    if (!article.published_at) return 'draft'
    return new Date(article.published_at) > new Date() ? 'scheduled' : 'published'
  }

  return (
    <>
      {confirmDialog}
      <style>{`
        .news-admin { padding-top: calc(var(--nav-h) + 32px); padding-bottom: 80px; }
        .news-admin-header {
          display: flex; align-items: center; justify-content: space-between;
          margin-bottom: 28px; flex-wrap: wrap; gap: 12px;
        }
        .news-admin-title {
          font-family: 'Syne', sans-serif;
          font-size: 28px; font-weight: 800;
          color: rgb(var(--c-ink-strong)); letter-spacing: -0.02em;
        }
        .article-list { display: flex; flex-direction: column; gap: 12px; }
        .article-row {
          background: rgb(var(--c-card) / 0.7);
          border: 1px solid rgb(var(--c-blue-mid) / 0.14);
          border-radius: 12px;
          padding: 14px 16px;
          display: flex; flex-direction: column; gap: 10px;
        }
        @media (min-width: 640px) {
          .article-row {
            flex-direction: row; align-items: center;
            padding: 16px 20px; gap: 16px;
          }
        }
        .article-row-info { flex: 1; min-width: 0; }
        .article-row-title {
          font-family: 'Syne', sans-serif;
          font-size: 15px; font-weight: 700;
          color: rgb(var(--c-ink)); letter-spacing: -0.01em;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
          max-width: 100%;
        }
        .article-row-meta {
          font-family: 'Outfit', sans-serif;
          font-size: 11px; color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k)));
          margin-top: 4px;
        }
        .article-row-actions { display: flex; gap: 8px; flex-wrap: wrap; }
        .btn-sm {
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 600;
          padding: 5px 12px; border-radius: 6px;
          border: 1px solid rgb(var(--c-blue-mid) / 0.3);
          background: rgba(37,99,235,0.08);
          color: rgb(var(--c-blue-bright)); cursor: pointer;
          transition: all 0.15s; text-decoration: none;
          display: inline-flex; align-items: center;
        }
        .btn-sm:hover { background: rgba(37,99,235,0.18); border-color: rgb(var(--c-blue-mid) / 0.5); }
        .btn-sm-green { border-color: rgb(var(--c-green) / 0.3); background: rgb(var(--c-green) / 0.08); color: rgb(var(--c-green-bright)); }
        .btn-sm-green:hover { background: rgb(var(--c-green) / 0.18); border-color: rgb(var(--c-green) / 0.5); }
        .btn-sm-red { border-color: rgb(var(--c-red) / 0.3); background: rgb(var(--c-red) / 0.08); color: rgb(var(--c-red-bright)); }
        .btn-sm-red:hover { background: rgb(var(--c-red) / 0.18); border-color: rgb(var(--c-red) / 0.5); }
        .btn-sm-sky { border-color: rgb(var(--c-sky) / 0.3); background: rgb(var(--c-sky) / 0.08); color: rgb(var(--c-sky)); }
        .btn-sm-sky:hover { background: rgb(var(--c-sky) / 0.18); border-color: rgb(var(--c-sky) / 0.5); }
        .badge-published {
          font-size: 9px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase;
          padding: 2px 7px; border-radius: 4px;
          background: rgb(var(--c-green) / 0.12); color: rgb(var(--c-green-bright));
          border: 1px solid rgb(var(--c-green) / 0.2);
        }
        .badge-draft {
          font-size: 9px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase;
          padding: 2px 7px; border-radius: 4px;
          background: rgb(var(--c-yellow) / 0.1); color: rgb(var(--c-amber));
          border: 1px solid rgb(var(--c-yellow) / 0.2);
        }
        .badge-scheduled {
          font-size: 9px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase;
          padding: 2px 7px; border-radius: 4px;
          background: rgb(var(--c-sky) / 0.1); color: rgb(var(--c-sky));
          border: 1px solid rgb(var(--c-sky) / 0.2);
        }
        .empty-state {
          text-align: center; padding: 60px 0;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
          font-family: 'Outfit', sans-serif; font-size: 14px;
        }
      `}</style>

      <div className="news-admin">
        <div className="container">
          <div className="news-admin-header">
            <div className="news-admin-title">News & Match Reports</div>
            <Link href="/admin/news/new" className="btn btn-primary" style={{ fontSize: 13, ...(readOnly ? { pointerEvents: 'none', opacity: 0.5 } : {}) }} aria-disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>
              + New Article
            </Link>
          </div>

          {error && <div role="alert" style={{ color: 'var(--red)', border: '1px solid var(--red)', borderRadius: 4, padding: '10px 14px', marginBottom: 16, fontSize: 13 }}>{error}</div>}
          {loading ? (
            <div className="empty-state">Loading…</div>
          ) : articles.length === 0 ? (
            <div className="empty-state">No articles yet. Create your first one.</div>
          ) : (
            <div className="article-list">
              {articles.map(a => (
                <div key={a.id} className="article-row">
                  <div className="article-row-info">
                    <div className="article-row-title">{a.title}</div>
                    <div className="article-row-meta">
                      <span className={
                        articleStatus(a) === 'published' ? 'badge-published' :
                        articleStatus(a) === 'scheduled' ? 'badge-scheduled' : 'badge-draft'
                      }>
                        {articleStatus(a) === 'published' ? 'Published' : articleStatus(a) === 'scheduled' ? 'Scheduled' : 'Draft'}
                      </span>
                      &nbsp;·&nbsp;
                      {categoryLabel(a.category)}
                      &nbsp;·&nbsp;
                      {new Date(a.created_at).toLocaleDateString('en-ZA')}
                      {a.match_id && <>&nbsp;· Linked to match</>}
                    </div>
                  </div>
                  <div className="article-row-actions">
                    <Link href={`/admin/news/${a.id}`} className="btn-sm">Edit</Link>
                    <button
                      className={`btn-sm ${
                        articleStatus(a) === 'published' ? 'btn-sm-red' :
                        articleStatus(a) === 'scheduled' ? 'btn-sm-sky' : 'btn-sm-green'
                      }`}
                      onClick={() => togglePublish(a)}
                      {...ro}
                    >
                      {articleStatus(a) === 'published' ? 'Unpublish' :
                        articleStatus(a) === 'scheduled' ? 'Cancel Schedule' : 'Publish'}
                    </button>
                    {articleStatus(a) === 'published' && (
                      <Link href={`/news/${a.slug}`} className="btn-sm" target="_blank">View</Link>
                    )}
                    <button className="btn-sm btn-sm-red" onClick={() => deleteArticle(a.id)} {...ro}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
