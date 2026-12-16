'use client'

import { useEffect, useState, useCallback, useId } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClub, useClubStatus } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { toDbError } from '@/lib/db/errors'
import { getArticleById, uploadImage, upsertArticle } from '@/lib/db/content'
import { getInningsStates, getMatch, getScorecard, listResults, type MatchWithRefs } from '@/lib/db/cricket'
import { buildReportFromScorecard, reportTextToHtml } from '@/lib/cricket/scorecardReport'
import ArticleEditor from '@/components/admin/ArticleEditor'
import { sanitizeArticleHtml } from '@/lib/content/sanitize'
import { resizeImageFile } from '@/lib/images/resize'
import { ARTICLE_CATEGORIES } from '@/lib/content/categories'
import ArticlePreviewModal from '@/components/admin/ArticlePreviewModal'

type Match = MatchWithRefs

function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

// Formats a Date into the `YYYY-MM-DDTHH:mm` string a `datetime-local` input
// expects, in the browser's local timezone (not UTC).
function toDatetimeLocalValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function ArticleEditorPage() {
  const uid = useId()
  const [confirmDialog, confirm] = useConfirm()
  const params = useParams()
  const router = useRouter()
  const isNew = params.id === 'new'

  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [content, setContent] = useState('')
  const [excerpt, setExcerpt] = useState('')
  const [matchId, setMatchId] = useState<string>('')
  const [publishedAt, setPublishedAt] = useState<string | null>(null)
  const [featuredImageUrl, setFeaturedImageUrl] = useState<string | null>(null)
  const [uploadingFeatured, setUploadingFeatured] = useState(false)
  const [featuredImageAlt, setFeaturedImageAlt] = useState('')
  const [metaDescription, setMetaDescription] = useState('')
  const [category, setCategory] = useState('general')
  const [scheduleAt, setScheduleAt] = useState('')
  const [showScheduler, setShowScheduler] = useState(false)
  const [showPreview, setShowPreview] = useState(false)

  const [matches, setMatches] = useState<Match[]>([])
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const [loading, setLoading] = useState(!isNew)
  const { readOnly } = useClubStatus()
  const club = useClub()
  const ro = { title: readOnly ? READ_ONLY_HINT : undefined }

  useEffect(() => {
    listResults(createBrowserDb()).then(setMatches).catch(() => setSaveMsg('Could not load completed matches.'))
  }, [])

  useEffect(() => {
    if (isNew) return
    getArticleById(createBrowserDb(), params.id as string)
      .then(data => {
        if (data) {
          setTitle(data.title)
          setSlug(data.slug)
          setSlugEdited(true)
          setContent(data.content_html)
          setExcerpt(data.excerpt ?? '')
          setMatchId(data.match_id ?? '')
          setPublishedAt(data.published_at ?? null)
          setFeaturedImageUrl(data.cover_image_path ?? null)
          setFeaturedImageAlt(data.cover_image_alt ?? '')
          setMetaDescription(data.meta_description ?? '')
          setCategory(data.category ?? 'general')
        }
      })
      .catch(e => setSaveMsg(toDbError(e).message))
      .finally(() => setLoading(false))
  }, [params.id, isNew])

  const handleTitleChange = (v: string) => {
    setTitle(v)
    if (!slugEdited) setSlug(slugify(v))
  }

  const onPickFeaturedImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploadingFeatured(true)
    try {
      const blob = await resizeImageFile(file)
      setFeaturedImageUrl(await uploadImage(createBrowserDb(), 'news-images', blob))
    } catch (err) {
      setSaveMsg(err instanceof Error && !('code' in err) ? err.message : `Featured image upload failed: ${toDbError(err).message}`)
    } finally {
      setUploadingFeatured(false)
    }
  }

  // Builds the report in the browser from the scorecard views and drops it into the editor as a draft body.
  const generateReport = useCallback(async () => {
    if (!matchId) return
    if (content.replace(/<[^>]*>/g, '').trim() && !(await confirm({ message: 'Replace the current content with a generated report?', confirmLabel: 'Replace' }))) return
    setGenerating(true)
    setSaveMsg('')
    try {
      const db = createBrowserDb()
      const [match, card, states] = await Promise.all([getMatch(db, matchId), getScorecard(db, matchId), getInningsStates(db, matchId)])
      if (card.innings.length === 0) { setSaveMsg('That match has no innings to report on.'); return }
      const text = buildReportFromScorecard({
        match, innings: card.innings, batting: card.batting, bowling: card.bowling, states,
        clubName: club.name, clubShortName: club.shortName,
      })
      setContent(sanitizeArticleHtml(reportTextToHtml(text)))
      if (!title.trim()) handleTitleChange(`${club.shortName} vs ${match.opponent.canonical_name}: match report`)
      setCategory('match_report')
      setSaveMsg('Report generated — review and edit before publishing.')
    } catch (e) {
      setSaveMsg('Could not generate report: ' + toDbError(e).message)
    } finally {
      setGenerating(false)
    }
  }, [matchId, content, club.name, club.shortName, title]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (mode: 'draft' | 'publish' | 'schedule') => {
    setSaving(true)
    setSaveMsg('')
    // Defense-in-depth: the "Confirm Schedule" button's disabled state is computed
    // at render time and can go stale if the popover sits open past the chosen
    // time with no re-render. Re-check right before writing to the DB.
    if (mode === 'schedule' && !(scheduleAt && new Date(scheduleAt) > new Date())) {
      setSaveMsg('That time has already passed — pick a new time and try again.')
      setSaving(false)
      return
    }
    const now = new Date().toISOString()
    const nextPublishedAt =
      mode === 'draft' ? null :
      mode === 'publish' ? now :
      scheduleAt ? new Date(scheduleAt).toISOString() : null
    const payload = {
      title: title.trim(),
      slug: slug.trim() || slugify(title.trim()),
      content_html: sanitizeArticleHtml(content),
      excerpt: excerpt.trim() || null,
      match_id: matchId || null,
      cover_image_path: featuredImageUrl,
      cover_image_alt: featuredImageAlt.trim() || null,
      meta_description: metaDescription.trim() || null,
      category,
      published_at: nextPublishedAt,
    }
    try {
      const saved = await upsertArticle(createBrowserDb(), isNew ? payload : { ...payload, id: params.id as string })
      if (isNew) { router.replace(`/admin/news/${saved.id}`) } else { setPublishedAt(nextPublishedAt) }
    } catch (e) {
      setSaveMsg('Error: ' + toDbError(e).message)
      setSaving(false)
      return
    }
    setSaveMsg(mode === 'draft' ? 'Draft saved.' : mode === 'publish' ? 'Published!' : 'Scheduled!')
    setSaving(false)
    setShowScheduler(false)
    if (mode === 'schedule') setScheduleAt('')
  }

  const isScheduleInPast = !!scheduleAt && new Date(scheduleAt) <= new Date()

  if (loading) return <div style={{ padding: 80, textAlign: 'center', color: 'var(--muted)' }}>Loading…</div>

  return (
    <>
      {confirmDialog}
      <style>{`
        .article-editor { padding-top: calc(var(--nav-h) + 32px); padding-bottom: 80px; max-width: 100vw; overflow-x: hidden; }
        .editor-header {
          display: flex; align-items: flex-start; justify-content: space-between;
          margin-bottom: 28px; flex-wrap: wrap; gap: 12px;
        }
        .editor-title-h {
          font-family: 'Syne', sans-serif;
          font-size: 24px; font-weight: 800; color: rgb(var(--c-ink-strong)); letter-spacing: -0.02em;
          min-width: 0; flex: 1;
        }
        .editor-actions { display: flex; gap: 10px; flex-shrink: 0; flex-wrap: wrap; }
        .field { margin-bottom: 20px; }
        .field label {
          display: block;
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 700;
          letter-spacing: 0.12em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
          margin-bottom: 7px;
        }
        .field input, .field select, .field textarea {
          width: 100%; box-sizing: border-box;
          background: rgb(var(--c-surface) / 0.6);
          border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          border-radius: 8px;
          padding: 10px 14px;
          color: rgb(var(--c-ink));
          font-family: 'Outfit', sans-serif; font-size: 14px;
          outline: none; transition: border-color 0.15s;
        }
        .field input:focus, .field select:focus, .field textarea:focus {
          border-color: rgb(var(--c-blue-mid) / 0.5);
        }
        .field textarea { min-height: 360px; resize: vertical; font-size: 13px; line-height: 1.7; }
        .field select option { background: rgb(var(--c-bg)); }
        .match-row {
          display: flex; gap: 10px; align-items: flex-end;
        }
        .match-row .field { flex: 1; margin-bottom: 0; }
        .generate-btn {
          flex-shrink: 0;
          font-family: 'Outfit', sans-serif;
          font-size: 12px; font-weight: 700;
          padding: 10px 16px; border-radius: 8px;
          background: rgb(var(--c-sky) / 0.1);
          border: 1px solid rgb(var(--c-sky) / 0.3);
          color: rgb(var(--c-sky)); cursor: pointer;
          transition: all 0.15s; white-space: nowrap;
        }
        .generate-btn:hover:not(:disabled) { background: rgb(var(--c-sky) / 0.2); }
        .generate-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .save-msg {
          font-family: 'Outfit', sans-serif; font-size: 12px;
          color: rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k))); margin-top: 12px;
        }
        .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        @media (max-width: 600px) { .two-col { grid-template-columns: 1fr; } .match-row { flex-direction: column; } }
      `}</style>

      <div className="article-editor">
        <div className="container" style={{ maxWidth: 820 }}>
          <div className="editor-header">
            <div className="editor-title-h">{isNew ? 'New Article' : 'Edit Article'}</div>
            <div className="editor-actions">
              <button className="btn btn-outline" onClick={() => save('draft')} disabled={saving || uploadingFeatured || readOnly} {...ro}>
                {saving ? 'Saving…' : uploadingFeatured ? 'Uploading image…' : 'Save Draft'}
              </button>
              <button className="btn btn-outline" onClick={() => setShowPreview(true)} disabled={saving || uploadingFeatured}>
                Preview
              </button>
              <button
                className="btn btn-outline"
                onClick={() => {
                  const next = !showScheduler
                  setShowScheduler(next)
                  if (!next) setScheduleAt('')
                }}
                disabled={saving || uploadingFeatured || readOnly} {...ro}
              >
                Schedule…
              </button>
              <button className="btn btn-primary" onClick={() => save('publish')} disabled={saving || uploadingFeatured || readOnly} {...ro}>
                {saving ? 'Saving…' : uploadingFeatured ? 'Uploading image…' : (publishedAt ? 'Update & Publish Now' : 'Publish Now')}
              </button>
            </div>
          </div>

          {showScheduler && (
            <div className="field" style={{ maxWidth: 320 }}>
              <label htmlFor={`${uid}-1`}>Publish at</label>
              <input id={`${uid}-1`}
                type="datetime-local"
                value={scheduleAt}
                min={toDatetimeLocalValue(new Date())}
                onChange={e => setScheduleAt(e.target.value)}
              />
              {isScheduleInPast && (
                <div className="save-msg" style={{ color: 'rgb(var(--c-red-bright))', marginTop: 6 }}>
                  Pick a time in the future.
                </div>
              )}
              <button
                className="btn btn-primary"
                style={{ marginTop: 10 }}
                disabled={!scheduleAt || saving || uploadingFeatured || isScheduleInPast || readOnly} {...ro}
                onClick={() => save('schedule')}
              >
                Confirm Schedule
              </button>
            </div>
          )}

          <div className="field">
            <label htmlFor={`${uid}-2`}>Title</label>
            <input id={`${uid}-2`}
              value={title}
              onChange={e => handleTitleChange(e.target.value)}
              placeholder="Article title…"
            />
          </div>

          <div className="two-col">
            <div className="field">
              <label htmlFor={`${uid}-3`}>Slug</label>
              <input id={`${uid}-3`}
                value={slug}
                onChange={e => { setSlug(e.target.value); setSlugEdited(true) }}
                placeholder="url-friendly-slug"
              />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-4`}>Excerpt (optional)</label>
              <input id={`${uid}-4`}
                value={excerpt}
                onChange={e => setExcerpt(e.target.value)}
                placeholder="Short preview text…"
              />
            </div>
          </div>

          <div className="two-col" style={{ marginTop: 20 }}>
            <div className="field">
              <label htmlFor={`${uid}-5`}>Category</label>
              <select id={`${uid}-5`} value={category} onChange={e => setCategory(e.target.value)}>
                {ARTICLE_CATEGORIES.map(c => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor={`${uid}-6`}>Meta Description ({metaDescription.length}/155)</label>
            <input id={`${uid}-6`}
              value={metaDescription}
              onChange={e => setMetaDescription(e.target.value.slice(0, 155))}
              placeholder="Short summary for search engines & link previews…"
              aria-label="Meta description"
            />
          </div>

          <div className="match-row">
            <div className="field">
              <label htmlFor={`${uid}-7`}>Linked Match (optional)</label>
              <select id={`${uid}-7`} value={matchId} onChange={e => setMatchId(e.target.value)}>
                <option value="">— No match linked —</option>
                {matches.map(m => (
                  <option key={m.id} value={m.id}>
                    {new Date(m.match_date).toLocaleDateString('en-ZA')} · {club.shortName} vs {m.opponent?.canonical_name ?? '?'}
                  </option>
                ))}
              </select>
            </div>
            <button
              className="generate-btn"
              disabled={!matchId || generating || readOnly}
              {...ro}
              onClick={generateReport}
            >
              {generating ? 'Generating…' : '⚡ Generate from match'}
            </button>
          </div>

          <div className="field">
            <label htmlFor={`${uid}-8`}>Featured Image (optional)</label>
            {featuredImageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={featuredImageUrl} alt={featuredImageAlt} style={{ maxWidth: 320, borderRadius: 8, marginBottom: 10, display: 'block' }} />
            )}
            <input id={`${uid}-8`} type="file" accept="image/*" onChange={onPickFeaturedImage} disabled={uploadingFeatured || readOnly} title={readOnly ? READ_ONLY_HINT : undefined} />
            {uploadingFeatured && <div className="save-msg">Uploading…</div>}
            {featuredImageUrl && (
              <input
                style={{ marginTop: 10 }}
                value={featuredImageAlt}
                maxLength={300}
                onChange={e => setFeaturedImageAlt(e.target.value)}
                placeholder="Alt text (for accessibility & SEO)"
                aria-label="Featured image alt text"
              />
            )}
          </div>

          <div className="field" style={{ marginTop: 20 }}>
            <label>Content</label>
            <ArticleEditor value={content} onChange={setContent} readOnly={readOnly} />
          </div>

          {saveMsg && <div className="save-msg">{saveMsg}</div>}
        </div>
      </div>

      {showPreview && (
        <ArticlePreviewModal
          title={title}
          category={category}
          featuredImageUrl={featuredImageUrl}
          featuredImageAlt={featuredImageAlt}
          content={content}
          matchId={matchId}
          onClose={() => setShowPreview(false)}
        />
      )}
    </>
  )
}
