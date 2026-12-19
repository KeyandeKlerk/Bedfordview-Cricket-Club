'use client'
import { useEffect, useId, useState } from 'react'
import { useClub, useClubStatus, useSession, useWords } from '@/components/layout/SessionProvider'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { acceptGuardianInvite, declineGuardianInvite, listMyGuardianInvites, type MyGuardianInvite } from '@/lib/db/people'
import { consentCopy, PRIVACY_NOTICE_VERSION } from '@/lib/privacy'
import { createBrowserDb } from '@/lib/supabase/browser'

type Relationship = 'parent' | 'guardian' | 'other'

/** Children this account was asked to confirm (roadmap 3.3). Shows nothing when there are none. */
export default function GuardianInvites({ onAnswered }: { onAnswered?: () => void }) {
  const { userId } = useSession()
  const [invites, setInvites] = useState<MyGuardianInvite[]>([])
  const [done, setDone] = useState<string | null>(null)

  useEffect(() => {
    if (!userId) return
    let gone = false
    listMyGuardianInvites(createBrowserDb()).then((rows) => { if (!gone) setInvites(rows) }).catch(() => {}) // an extra; the page works without it
    return () => { gone = true }
  }, [userId])

  function answered(id: string, message: string) {
    setInvites((rows) => rows.filter((r) => r.player_id !== id))
    setDone(message)
    onAnswered?.()
  }

  if (invites.length === 0 && !done) return null
  return (
    <section aria-label="Please confirm your child" style={{ margin: '16px 0', display: 'grid', gap: 12 }}>
      {done && <div role="status" style={{ padding: '12px 14px', borderRadius: 8, fontSize: 14, background: 'rgb(var(--c-green) / 0.12)', border: '1px solid rgb(var(--c-green) / 0.4)', color: 'rgb(var(--c-green-bright))' }}>{done}</div>}
      {invites.map((i) => <Invite key={i.player_id} invite={i} onAnswered={answered} />)}
    </section>
  )
}

function Invite({ invite, onAnswered }: { invite: MyGuardianInvite; onAnswered: (id: string, message: string) => void }) {
  const uid = useId()
  const w = useWords()
  const club = useClub()
  const { readOnly } = useClubStatus()
  const [relationship, setRelationship] = useState<Relationship>('parent')
  const [agreed, setAgreed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dialog, confirm] = useConfirm()
  const name = `${invite.first_name} ${invite.last_initial}.`

  async function answer(write: () => Promise<void>, message: string) {
    setSaving(true)
    setError(null)
    try {
      await write()
      onAnswered(invite.player_id, message)
    } catch (e) {
      setError(toDbError(e).message)
      setSaving(false)
    }
  }

  async function decline() {
    if (!await confirm({ message: `Say no for ${name}? ${club.name} will see that you did not agree. ${invite.waiting ? `${invite.first_name} stays hidden from visitors.` : ''}`, confirmLabel: 'Do not agree' })) return
    await answer(() => declineGuardianInvite(createBrowserDb(), invite.player_id), `${club.name} will see that you did not agree for ${name}`)
  }

  return (
    <div className="card" style={{ padding: 18, cursor: 'default' }} role="group" aria-label={name}>
      {dialog}
      <strong style={{ color: 'var(--text)', fontSize: 16 }}>Is {name} your child?</strong>
      <p style={{ fontSize: 14, color: 'var(--muted)', margin: '6px 0 12px' }}>
        {club.name} added {invite.first_name} for cricket and needs a parent or guardian to agree.{invite.waiting && ` Until then visitors do not see ${invite.first_name}’s name.`}
      </p>
      <label htmlFor={`${uid}-rel`} style={{ display: 'block', fontSize: 13, color: 'var(--muted)', marginBottom: 6 }}>I am the child’s</label>
      <select id={`${uid}-rel`} value={relationship} onChange={(e) => setRelationship(e.target.value as Relationship)} disabled={saving || readOnly}
        style={{ minHeight: 44, width: '100%', maxWidth: 260, padding: '8px 12px', fontSize: 16, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text)' }}>
        <option value="parent">Parent</option>
        <option value="guardian">Guardian</option>
        <option value="other">Other carer</option>
      </select>
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', margin: '14px 0', fontSize: 14, color: 'var(--text)', cursor: 'pointer' }}>
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={saving || readOnly} style={{ width: 20, height: 20, flexShrink: 0 }} />
        <span>{consentCopy(w.org).guardian_consent.help} I have read the <a href="/club/privacy" target="_blank" style={{ color: 'var(--accent-text)' }}>privacy notice</a>.</span>
      </label>
      {error && <div role="alert" style={{ color: 'var(--red)', fontSize: 14, marginBottom: 12 }}>{error}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn btn-primary" disabled={!agreed || saving || readOnly} title={readOnly ? READ_ONLY_HINT : undefined}
          onClick={() => answer(() => acceptGuardianInvite(createBrowserDb(), invite.player_id, relationship, PRIVACY_NOTICE_VERSION), `Thank you. ${name} is confirmed; you can manage their details under Family.`)}>
          {saving ? 'Saving…' : 'I agree'}
        </button>
        <button className="btn btn-ghost" disabled={saving || readOnly} title={readOnly ? READ_ONLY_HINT : undefined} onClick={decline}>Not my child, or I do not agree</button>
      </div>
    </div>
  )
}
