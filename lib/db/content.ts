import type { Database } from '@/lib/database.types'
import { sanitizeArticleHtml } from '@/lib/content/sanitize'
import { DbError, toDbError, unwrap } from './errors'
import { firstRow, pageRange, type PageOpts } from './paging'
import type { Db } from './types'

type Tables = Database['public']['Tables']
export type Article = Tables['articles']['Row']
export type Notification = Tables['notifications']['Row']
export type Enquiry = Tables['enquiries']['Row']
export type EnquiryStatus = 'new' | 'handled' | 'spam'
export type ArticleInput = Pick<Tables['articles']['Insert'],
  'slug' | 'title' | 'excerpt' | 'content_html' | 'category' | 'cover_image_path' | 'cover_image_alt' | 'meta_description' | 'published_at' | 'match_id'> & { id?: string }

// ── articles ────────────────────────────────────────────────────────────────

/** Published articles (RLS hides drafts/future-dated from non-admins; the filter keeps admins' public view honest). */
export async function listArticles(db: Db, opts?: PageOpts & { category?: string }): Promise<Article[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('articles').select('*').not('published_at', 'is', null).lte('published_at', new Date().toISOString())
  if (opts?.category) q = q.eq('category', opts.category)
  return unwrap(await q.order('published_at', { ascending: false }).order('id').range(a, b))
}

export async function listArticlesAdmin(db: Db, opts?: PageOpts): Promise<Article[]> {
  const [a, b] = pageRange(opts)
  return unwrap(await db.from('articles').select('*').order('created_at', { ascending: false }).order('id').range(a, b))
}

export async function getArticleById(db: Db, id: string): Promise<Article | null> {
  return unwrap(await db.from('articles').select('*').eq('id', id).maybeSingle())
}

export async function getArticleBySlug(db: Db, slug: string): Promise<Article | null> {
  return unwrap(await db.from('articles').select('*').eq('slug', slug).maybeSingle())
}

/** Public URL for an article's cover image (the column holds either a storage path or a full URL). */
export function articleCoverUrl(db: Db, coverImagePath: string | null): string | null {
  if (!coverImagePath) return null
  if (/^https?:\/\//i.test(coverImagePath)) return coverImagePath
  return db.storage.from('news-images').getPublicUrl(coverImagePath).data.publicUrl
}

/** The published match report linked to a match, if any. */
export async function getMatchReportArticle(db: Db, matchId: string): Promise<Article | null> {
  const rows = unwrap(
    await db.from('articles').select('*').eq('match_id', matchId).not('published_at', 'is', null)
      .lte('published_at', new Date().toISOString()).order('published_at', { ascending: false }).limit(1),
  )
  return rows[0] ?? null
}

/** Insert, or update when `input.id` is given. HTML is sanitised before it is saved. */
export async function upsertArticle(db: Db, input: ArticleInput): Promise<Article> {
  const { id, ...rest } = input
  const row = rest.content_html === undefined ? rest : { ...rest, content_html: sanitizeArticleHtml(rest.content_html) }
  if (id) return firstRow(unwrap(await db.from('articles').update(row).eq('id', id).select('*')))
  return unwrap(await db.from('articles').insert(row).select('*').single())
}

export async function deleteArticle(db: Db, id: string): Promise<void> {
  firstRow(unwrap(await db.from('articles').delete().eq('id', id).select('id')), 'NOT_FOUND')
}

// ── notifications ───────────────────────────────────────────────────────────

export async function listNotifications(db: Db, opts?: PageOpts): Promise<Notification[]> {
  const [a, b] = pageRange(opts)
  return unwrap(await db.from('notifications').select('*').order('created_at', { ascending: false }).order('id').range(a, b))
}

/** Unread count for the caller (RLS limits notifications to their own). */
export async function countUnreadNotifications(db: Db): Promise<number> {
  const { count, error } = await db.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)
  if (error) throw toDbError(error)
  return count ?? 0
}

/** Returns how many of the caller's own notifications were newly marked read. */
export async function markNotificationsRead(db: Db, ids: string[]): Promise<number> {
  return unwrap(await db.rpc('mark_notifications_read', { ids }))
}

/** Whether the caller gets notification emails (on unless they turned it off). */
export async function getEmailNotifications(db: Db, userId: string): Promise<boolean> {
  const { data, error } = await db.from('notification_settings').select('email_notifications').eq('user_id', userId).maybeSingle()
  if (error) throw toDbError(error)
  return data?.email_notifications ?? true
}

export async function setEmailNotifications(db: Db, enabled: boolean): Promise<void> {
  unwrap(await db.rpc('set_email_notifications', { enabled }))
}

// ── email delivery (admin) ──────────────────────────────────────────────────

export type EmailDeliveryStatus = {
  enabled: boolean
  provider: 'resend' | 'mailpit'
  from_address: string | null
  pending: number
  failed: number
  sent_last_7_days: number
}
export type EmailFailure = Database['public']['Functions']['list_email_failures']['Returns'][number]

export async function getEmailDeliveryStatus(db: Db): Promise<EmailDeliveryStatus> {
  return unwrap(await db.rpc('email_delivery_status')) as unknown as EmailDeliveryStatus
}

export async function listEmailFailures(db: Db, maxRows = 50): Promise<EmailFailure[]> {
  return unwrap(await db.rpc('list_email_failures', { max_rows: maxRows }))
}

export async function retryEmail(db: Db, emailId: string): Promise<void> {
  unwrap(await db.rpc('retry_email', { email_id: emailId }))
}

let channelSeq = 0

/** Realtime inserts for one user. Unique topic per call (realtime-js reuses channels by topic). Returns a sync unsubscribe. */
/**
 * `onStatus` reports the channel state: `SUBSCRIBED` (joined), then `READY` once Realtime confirms the
 * postgres_changes subscription (inserts are delivered from then on; can lag the join on a cold stack),
 * or `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED`.
 */
export function subscribeNotifications(
  db: Db, userId: string, onInsert: (n: Notification) => void, onStatus?: (status: string) => void,
  onUpdate?: (n: Notification) => void,
): () => void {
  let channel = db
    .channel(`notifications:${userId}:${++channelSeq}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      (p) => onInsert(p.new as Notification))
  // Read receipts (mark_notifications_read in another tab or device).
  if (onUpdate) {
    channel = channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      (p) => onUpdate(p.new as Notification))
  }
  channel = channel
    .on('system', {}, (p: { extension?: string; status?: string }) => {
      if (p?.extension === 'postgres_changes' && p?.status === 'ok') onStatus?.('READY')
    })
    .subscribe((status) => onStatus?.(status))
  return () => { void db.removeChannel(channel) }
}

// ── enquiries ───────────────────────────────────────────────────────────────

export type EnquiryInput = { name: string; email: string; phone?: string; subject?: string; message: string }

/** Call from the browser client (rate limit keys on the caller's IP / user id). */
export async function submitEnquiry(db: Db, input: EnquiryInput): Promise<string> {
  return unwrap(await db.rpc('submit_enquiry', {
    name: input.name, email: input.email, phone: input.phone ?? '', subject: input.subject ?? '', message: input.message,
  }))
}

export async function listEnquiries(db: Db, opts?: PageOpts & { status?: EnquiryStatus }): Promise<Enquiry[]> {
  const [a, b] = pageRange(opts)
  let q = db.from('enquiries').select('*')
  if (opts?.status) q = q.eq('status', opts.status)
  return unwrap(await q.order('created_at', { ascending: false }).order('id').range(a, b))
}

/** handled_by is set by a DB trigger. */
export async function updateEnquiryStatus(db: Db, id: string, status: EnquiryStatus): Promise<Enquiry> {
  return firstRow(unwrap(await db.from('enquiries').update({ status }).eq('id', id).select('*')))
}

// ── storage ─────────────────────────────────────────────────────────────────

export type ImageBucket = 'club-assets' | 'news-images' | 'product-images'

const EXT_BY_TYPE: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg',
}

/** Uploads to a public bucket under the caller's user id; returns the public URL. */
export async function uploadImage(db: Db, bucket: ImageBucket, file: Blob | File): Promise<string> {
  // The extension comes from the blob's MIME type only; a user-chosen file name is never trusted.
  const ext = EXT_BY_TYPE[file.type]
  if (!ext) throw new DbError('INVALID_INPUT', 'Unsupported image type')
  const { data: { user }, error: userError } = await db.auth.getUser()
  if (userError || !user) throw toDbError(userError ?? new DbError('NOT_AUTHENTICATED'))
  const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
  const { error } = await db.storage.from(bucket).upload(path, file, { contentType: file.type })
  if (error) throw toDbError(error)
  return db.storage.from(bucket).getPublicUrl(path).data.publicUrl
}
