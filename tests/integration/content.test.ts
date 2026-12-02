import { describe, it, expect } from 'vitest'
import { anonDb, anonDbWithHeaders, serviceDb, signInAs } from './helpers'
import { isDbError } from '@/lib/db/errors'
import {
  listArticles, listArticlesAdmin, getArticleBySlug, upsertArticle, deleteArticle,
  listNotifications, markNotificationsRead, subscribeNotifications,
  submitEnquiry, listEnquiries, updateEnquiryStatus,
} from '@/lib/db/content'
import { listAuditEvents } from '@/lib/db/audit'

const uniq = () => `t6-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

describe('content', () => {
  it('anon_reads_published_only', async () => {
    const admin = await signInAs('admin')
    const pub = await upsertArticle(admin, { slug: uniq(), title: 'Pub', content_html: '<p>x</p>', published_at: new Date(Date.now() - 60000).toISOString() })
    const draft = await upsertArticle(admin, { slug: uniq(), title: 'Draft', content_html: '<p>x</p>', published_at: null })
    const future = await upsertArticle(admin, { slug: uniq(), title: 'Future', content_html: '<p>x</p>', published_at: new Date(Date.now() + 86400000).toISOString() })
    const anon = anonDb()
    const list = await listArticles(anon, { page: 0 })
    const ids = list.map((a) => a.id)
    expect(ids).toContain(pub.id)
    expect(ids).not.toContain(draft.id)
    expect(ids).not.toContain(future.id)
    expect((await getArticleBySlug(anon, pub.slug))?.id).toBe(pub.id)
    expect(await getArticleBySlug(anon, draft.slug)).toBeNull()
    expect((await listArticlesAdmin(admin)).map((a) => a.id)).toContain(draft.id)
    await deleteArticle(admin, pub.id); await deleteArticle(admin, draft.id); await deleteArticle(admin, future.id)
  })

  it('admin_upserts_article_sanitised', async () => {
    const admin = await signInAs('admin')
    const a = await upsertArticle(admin, { slug: uniq(), title: 'S', content_html: '<p>hi</p><script>alert(1)</script>' })
    expect(a.content_html).toBe('<p>hi</p>')
    const b = await upsertArticle(admin, { id: a.id, slug: a.slug, title: 'S2', content_html: '<p onclick="x()">y</p>' })
    expect(b.id).toBe(a.id)
    expect(b.title).toBe('S2')
    expect(b.content_html).toBe('<p>y</p>')
    await deleteArticle(admin, a.id)
  })

  it('coach_cannot_write_article', async () => {
    const coach = await signInAs('coach')
    await expect(upsertArticle(coach, { slug: uniq(), title: 'No' })).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
  })

  it('notifications_mark_read_own_only', async () => {
    const svc = serviceDb()
    const player = await signInAs('player')
    const coach = await signInAs('coach')
    const { data: pu } = await player.auth.getUser()
    const { data: cu } = await coach.auth.getUser()
    const mk = async (uid: string) => {
      const { data, error } = await svc.from('notifications')
        .insert({ user_id: uid, type: 't6', title: 'T', idempotency_key: uniq() }).select('id').single()
      if (error) throw error
      return data.id
    }
    const mine = await mk(pu.user!.id)
    const theirs = await mk(cu.user!.id)
    const list = await listNotifications(player, { page: 0 })
    expect(list.map((n) => n.id)).toContain(mine)
    expect(list.map((n) => n.id)).not.toContain(theirs)
    expect(await markNotificationsRead(player, [mine, theirs])).toBe(1)
    const { data } = await svc.from('notifications').select('id, read_at').in('id', [mine, theirs])
    expect(data!.find((r) => r.id === mine)!.read_at).not.toBeNull()
    expect(data!.find((r) => r.id === theirs)!.read_at).toBeNull()
  })

  it('subscribe_notifications_receives_own_insert', async () => {
    const player = await signInAs('player')
    const { data: pu } = await player.auth.getUser()
    await player.realtime.setAuth((await player.auth.getSession()).data.session!.access_token)
    const got: string[] = []
    let status = ''
    const unsub = subscribeNotifications(player, pu.user!.id, (n) => got.push(n.id), (s) => { status = s })
    // Wait for the join to complete (a cold CI stack can take well over the old fixed 4 s sleep).
    for (let i = 0; i < 120 && status !== 'SUBSCRIBED'; i++) await new Promise((r) => setTimeout(r, 250))
    expect(status).toBe('SUBSCRIBED')
    // postgres_changes also needs the server-side subscription registered after the join ack.
    await new Promise((r) => setTimeout(r, 1000))
    const { data } = await serviceDb().from('notifications')
      .insert({ user_id: pu.user!.id, type: 't6', title: 'RT', idempotency_key: uniq() }).select('id').single()
    for (let i = 0; i < 60 && !got.includes(data!.id); i++) await new Promise((r) => setTimeout(r, 250))
    unsub()
    expect(got).toContain(data!.id)
  }, 60_000)

  it('enquiry_rate_limited_after_5', async () => {
    const db = anonDbWithHeaders({ 'cf-connecting-ip': `10.6.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` })
    const input = { name: 'Rate', email: 'rate@example.com', message: 'hello' }
    for (let i = 0; i < 5; i++) expect(await submitEnquiry(db, { ...input, subject: `s${i}` })).toBeTruthy()
    await expect(submitEnquiry(db, input)).rejects.toSatisfy((e) => isDbError(e, 'RATE_LIMITED'))
  })

  it('admin_lists_enquiries', async () => {
    const admin = await signInAs('admin')
    const subject = uniq()
    const id = await submitEnquiry(anonDbWithHeaders({ 'cf-connecting-ip': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` }), { name: 'N', email: 'n@example.com', phone: '1', subject, message: 'm' })
    const all = await listEnquiries(admin)
    expect(all.find((e) => e.id === id)?.status).toBe('new')
    await updateEnquiryStatus(admin, id, 'handled')
    expect((await listEnquiries(admin, { status: 'handled' })).find((e) => e.id === id)?.handled_by).not.toBeNull()
    expect((await listEnquiries(admin, { status: 'new' })).map((e) => e.id)).not.toContain(id)
    expect(await listEnquiries(await signInAs('coach'))).toEqual([])
  })

  it('audit_events_filter_by_table', async () => {
    const admin = await signInAs('admin')
    const a = await upsertArticle(admin, { slug: uniq(), title: 'Aud' })
    const events = await listAuditEvents(admin, { table_name: 'articles', record_id: a.id })
    expect(events.length).toBeGreaterThan(0)
    expect(events.every((e) => e.table_name === 'articles' && e.record_id === a.id)).toBe(true)
    await deleteArticle(admin, a.id)
    await expect(listAuditEvents(await signInAs('coach'), {})).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
  })
})
