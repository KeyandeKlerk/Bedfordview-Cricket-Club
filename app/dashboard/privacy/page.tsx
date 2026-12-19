'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useSession, useWords } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import {
  exportMyData, getMyPlayer, getPlayerPrivate, giveConsent, listConsents, listMyDependants, updatePlayerPrivate,
  withdrawConsent, type Consent, type Player, type PlayerPrivate,
} from '@/lib/db/people'
import { consentCopy, currentConsent, PRIVACY_NOTICE_VERSION, privacyNoticeDue, type ConsentKind } from '@/lib/privacy'
import { deleteMyAccountAction } from './actions'

type Subject = { player: Player; self: boolean }

const DETAIL_FIELDS: [keyof Omit<PlayerPrivate, 'player_id'>, string, string][] = [
  ['phone', 'Phone', 'tel'], ['email', 'Contact email', 'email'], ['date_of_birth', 'Date of birth', 'date'],
  ['emergency_contact_name', 'Emergency contact name', 'text'], ['emergency_contact_phone', 'Emergency contact phone', 'tel'],
  ['medical_notes', 'Medical notes (coaches and admins only)', 'text'],
]

/** POPIA self-service (P4-2): consents, own details (correction), data export (access), account deletion. */
export default function PrivacyPage() {
  const w = useWords()
  const { userId, email } = useSession()
  const { readOnly } = useClubStatus()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [consents, setConsents] = useState<Consent[]>([])
  const [details, setDetails] = useState<Record<string, string> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const load = useCallback(async () => {
    if (!userId) return
    const db = createBrowserDb()
    const [me, deps] = await Promise.all([getMyPlayer(db, userId), listMyDependants(db)])
    const subs: Subject[] = [...(me ? [{ player: me, self: true }] : []), ...deps.map((d) => ({ player: d, self: false }))]
    setSubjects(subs)
    setConsents(await listConsents(db, subs.map((s) => s.player.id)))
    if (me) {
      const priv = await getPlayerPrivate(db, me.id)
      setDetails(Object.fromEntries(DETAIL_FIELDS.map(([k]) => [k, priv?.[k] ?? ''])))
    }
  }, [userId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
    load().catch((e) => setError(toDbError(e).message))
  }, [load])

  async function run(key: string, fn: () => Promise<void>, done?: string) {
    setBusy(key); setError(null); setNotice(null)
    try {
      await fn()
      await load()
      if (done) setNotice(done)
    } catch (e) {
      setError(toDbError(e).message)
      await load().catch(() => undefined)
    } finally {
      setBusy(null)
    }
  }

  const rowsFor = (playerId: string) => consents.filter((c) => c.subject_player_id === playerId)

  function toggle(playerId: string, kind: ConsentKind, on: boolean) {
    const cur = currentConsent(rowsFor(playerId), kind)
    const now = new Date().toISOString()
    // Optimistic: the checkbox follows the click; load() (or a failure) replaces this with the server's rows.
    setConsents((cs) => on
      ? [{ id: `pending-${kind}`, subject_player_id: playerId, given_by_user_id: userId, kind, version: PRIVACY_NOTICE_VERSION, given_at: now, withdrawn_at: null }, ...cs]
      : cs.map((c) => (c.id === cur?.id ? { ...c, withdrawn_at: now } : c)))
    return run(`${playerId}:${kind}`, async () => {
      if (on) await giveConsent(createBrowserDb(), playerId, kind, PRIVACY_NOTICE_VERSION)
      else if (cur) await withdrawConsent(createBrowserDb(), cur.id)
    })
  }

  async function download() {
    await run('export', async () => {
      const data = await exportMyData(createBrowserDb())
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `my-data-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
    })
  }

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault()
    const me = subjects.find((s) => s.self)
    if (!me || !details) return
    const patch = Object.fromEntries(DETAIL_FIELDS.map(([k]) => [k, details[k].trim() || null]))
    await run('details', () => updatePlayerPrivate(createBrowserDb(), me.player.id, patch), 'Your details are saved.')
  }

  async function deleteAccount(e: React.FormEvent) {
    e.preventDefault()
    setBusy('delete'); setError(null)
    const res = await deleteMyAccountAction(password)
    if (res.ok) {
      window.location.assign('/?account=deleted')
      return
    }
    setError(res.error)
    setBusy(null)
  }

  const kindsFor = (s: Subject): ConsentKind[] =>
    s.player.is_junior && !s.self ? ['privacy_notice', 'guardian_consent', 'photo'] : ['privacy_notice', 'photo', 'marketing']

  return (
    <div className="container" style={{ maxWidth: 760, paddingTop: 32, paddingBottom: 60 }}>
      <style>{`
        .pv-card { background: rgb(var(--c-card) / 0.7); border: 1px solid var(--border); border-radius: 14px; padding: 20px; margin-bottom: 18px; }
        .pv-title { font-family: var(--font-display); font-weight: 800; font-size: 18px; margin-bottom: 6px; }
        .pv-sub { color: var(--muted); font-size: 13px; margin-bottom: 14px; line-height: 1.6; }
        .pv-row { display: flex; align-items: flex-start; gap: 12px; padding: 10px 0; border-top: 1px solid rgb(var(--c-veil) / 0.05); }
        .pv-row input[type=checkbox] { width: 18px; height: 18px; margin-top: 2px; accent-color: rgb(var(--c-blue-mid)); flex-shrink: 0; }
        .pv-row-label { font-weight: 600; font-size: 14px; }
        .pv-row-help { color: var(--muted); font-size: 12px; }
        .pv-grid { display: grid; grid-template-columns: 1fr; gap: 12px; }
        @media (min-width: 640px) { .pv-grid { grid-template-columns: 1fr 1fr; } }
      `}</style>

      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, marginBottom: 6 }}>Privacy &amp; your data</h1>
      <p className="pv-sub">
        How we use your information is set out in the <Link href="/club/privacy" style={{ color: 'var(--accent-text)' }}>privacy notice</Link>.
        Here you can manage consents, correct your details, download your data or delete your account.
      </p>

      {error && <p role="alert" style={{ color: 'rgb(var(--c-red-soft))', fontSize: 14, marginBottom: 12 }}>{error}</p>}
      {notice && <p role="status" style={{ color: 'rgb(var(--c-green-soft))', fontSize: 14, marginBottom: 12 }}>{notice}</p>}

      <section className="pv-card" data-testid="consents">
        <div className="pv-title">Consents</div>
        {subjects.length === 0 ? (
          <p className="pv-sub">
            Consents are recorded per {w.person}. <Link href="/dashboard" style={{ color: 'var(--accent-text)' }}>Create your {w.person} profile</Link> or
            add a child on <Link href="/dashboard/family" style={{ color: 'var(--accent-text)' }}>Family</Link> first.
          </p>
        ) : subjects.map((s) => {
          const rows = rowsFor(s.player.id)
          return (
            <div key={s.player.id} data-testid={`consents-${s.player.id}`} style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 13, color: 'var(--accent-text)', fontWeight: 700, margin: '8px 0 2px' }}>
                {s.self ? 'You' : `${s.player.first_name} ${s.player.last_name}`}
              </div>
              {kindsFor(s).map((kind) => {
                const on = kind === 'privacy_notice' ? !privacyNoticeDue(rows) : currentConsent(rows, kind) !== null
                const key = `${s.player.id}:${kind}`
                return (
                  <label key={kind} className="pv-row">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={busy === key || (readOnly && !on) || (kind === 'privacy_notice' && on)}
                      title={readOnly && !on ? READ_ONLY_HINT : undefined}
                      onChange={(e) => toggle(s.player.id, kind, e.target.checked)}
                      aria-label={`${consentCopy(w.org)[kind].label}${s.self ? '' : ` for ${s.player.first_name}`}`}
                    />
                    <span>
                      <span className="pv-row-label">{consentCopy(w.org)[kind].label}</span>
                      <span className="pv-row-help" style={{ display: 'block' }}>
                        {consentCopy(w.org)[kind].help}
                        {kind === 'privacy_notice' && on ? ' Accepted.' : ''}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          )
        })}
      </section>

      {details && (
        <section className="pv-card">
          <div className="pv-title">My details</div>
          <p className="pv-sub">Only you, coaches and admins see these. Keep your emergency contact up to date.</p>
          <form onSubmit={saveDetails}>
            <div className="pv-grid">
              {DETAIL_FIELDS.map(([k, label, type]) => (
                <div key={k} style={k === 'medical_notes' ? { gridColumn: '1 / -1' } : undefined}>
                  <label htmlFor={`pv-${k}`}>{label}</label>
                  <input id={`pv-${k}`} className="input" type={type} value={details[k]}
                    onChange={(e) => setDetails((d) => (d ? { ...d, [k]: e.target.value } : d))} />
                </div>
              ))}
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: 14 }} disabled={busy === 'details' || readOnly}
              title={readOnly ? READ_ONLY_HINT : undefined}>
              {busy === 'details' ? 'Saving…' : 'Save details'}
            </button>
          </form>
        </section>
      )}

      <section className="pv-card">
        <div className="pv-title">Download your data</div>
        <p className="pv-sub">A JSON file with everything we hold about you and your children: profile, private details, consents, availability, selections, memberships, orders and notifications.</p>
        <button type="button" className="btn btn-ghost" onClick={download} disabled={busy === 'export'}>
          {busy === 'export' ? 'Preparing…' : 'Download my data'}
        </button>
      </section>

      <section className="pv-card" style={{ borderColor: 'rgb(var(--c-red) / 0.35)' }}>
        <div className="pv-title">Delete my account</div>
        <p className="pv-sub">
          This signs you out for good. Your private details and consents are removed and your {w.person} profile is archived.
          Your name stays on past scorecards and statistics, and orders are kept for 7 years as financial records.
          Children you added stay on record; ask a coach if they should be removed too.
        </p>
        <form onSubmit={deleteAccount}>
          <label htmlFor="pv-password">Password for {email}</label>
          <input id="pv-password" className="input" type="password" autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} style={{ maxWidth: 320 }} />
          <label className="pv-row" style={{ borderTop: 'none' }}>
            <input type="checkbox" checked={confirmDelete} onChange={(e) => setConfirmDelete(e.target.checked)} />
            <span className="pv-row-help">I understand this cannot be undone.</span>
          </label>
          <button type="submit" className="btn" style={{ background: '#b91c1c', color: '#fff' }}
            disabled={!password || !confirmDelete || busy === 'delete'}>
            {busy === 'delete' ? 'Deleting…' : 'Delete my account'}
          </button>
        </form>
      </section>
    </div>
  )
}
