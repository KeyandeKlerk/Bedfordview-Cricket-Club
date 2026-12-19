'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { createMyPlayer, giveConsent } from '@/lib/db/people'
import { PRIVACY_NOTICE_VERSION } from '@/lib/privacy'
import { toDbError } from '@/lib/db/errors'
import { useClubStatus, useWords } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { isAdultDob, type ProfileCardState } from '@/lib/profile-state'

const UNDER_18_HINT = 'A parent or guardian can add you from their account.'

/** Dashboard card: create my player profile / awaiting club approval. `state` comes from profileCardState(). */
export default function CreateProfileCard({ state }: { state: Exclude<ProfileCardState, 'none'> }) {
  const w = useWords()
  const router = useRouter()
  const { readOnly } = useClubStatus()
  const [form, setForm] = useState({ first: '', last: '', dob: '', phone: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [underAge, setUnderAge] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  async function submit() {
    setError(null); setUnderAge(false)
    if (!form.first.trim() || !form.last.trim() || !form.dob) {
      setError('Please enter your first name, last name and date of birth.')
      return
    }
    setSaving(true)
    try {
      const db = createBrowserDb()
      const playerId = await createMyPlayer(db, {
        first_name: form.first.trim(), last_name: form.last.trim(), date_of_birth: form.dob,
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
      })
      // Evidence of the notice accepted at sign-up, now that there is a player to record it against (POPIA).
      await giveConsent(db, playerId, 'privacy_notice', PRIVACY_NOTICE_VERSION).catch(() => undefined)
      setSubmitted(true)
      router.refresh()
    } catch (e) {
      const err = toDbError(e)
      setError(err.message)
      // INVALID_INPUT with an under-18 date of birth: point to the guardian route.
      if (err.code === 'INVALID_INPUT' && !isAdultDob(form.dob)) setUnderAge(true)
    }
    setSaving(false)
  }

  const box: React.CSSProperties = {
    background: 'rgb(var(--c-blue-mid) / 0.06)', border: '1px solid rgb(var(--c-blue-mid) / 0.28)', borderRadius: 14, padding: '18px 20px',
  }

  if (state === 'awaiting_approval' || submitted) {
    return (
      <div className="db-card" style={box} data-profile-card="awaiting">
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 14, color: 'rgb(var(--c-amber))', marginBottom: 4 }}>⏳ Awaiting approval</div>
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>
          Your {w.person} profile has been created. An admin or coach will activate it shortly.
        </div>
      </div>
    )
  }

  const input = (k: keyof typeof form, label: string, type = 'text') => (
    <div style={{ marginBottom: 10 }}>
      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)))', marginBottom: 4 }}>{label}</label>
      <input className="input" style={{ width: '100%' }} type={type} value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />
    </div>
  )

  return (
    <div className="db-card" style={box} data-profile-card="create">
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 14, color: 'var(--text)', marginBottom: 4 }}>Create my {w.person} profile</div>
      <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14 }}>
        Playing for the {w.org}? Create your profile to submit availability. An admin or coach approves new profiles before they go live.
      </div>
      {error && (
        <div style={{ padding: '10px 12px', borderRadius: 8, background: 'rgb(var(--c-red) / 0.1)', border: '1px solid rgb(var(--c-red) / 0.3)', color: 'rgb(var(--c-red-soft))', fontSize: 13, marginBottom: 12 }}>
          {error}{underAge && <> {UNDER_18_HINT}</>}
        </div>
      )}
      {input('first', 'First name')}
      {input('last', 'Last name')}
      {input('dob', 'Date of birth', 'date')}
      {input('phone', 'Phone (optional)', 'tel')}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
        <button className="btn btn-primary" disabled={saving || readOnly} title={readOnly ? READ_ONLY_HINT : undefined} onClick={submit}>{saving ? 'Creating…' : `Create my ${w.person} profile`}</button>
        <Link href="/claim-profile" style={{ color: 'var(--blue-mid)', fontSize: 13, fontWeight: 600 }}>Claim an existing profile</Link>
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10 }}>
        Under 18? {UNDER_18_HINT}
      </div>
    </div>
  )
}
