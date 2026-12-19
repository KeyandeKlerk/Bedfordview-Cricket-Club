'use client'
import { useEffect, useState, useId } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useSession, useClubStatus, useWords } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import {
  addDependant, listPlayerPrivate, giveConsent, inviteDependantClaim, listMyDependants, updatePlayerPrivate,
  type Dependant, type PlayerPrivate,
} from '@/lib/db/people'
import { toDbError } from '@/lib/db/errors'
import { consentCopy, PRIVACY_NOTICE_VERSION } from '@/lib/privacy'
import { age, isOldEnoughToClaim, validateDependentForm } from '@/lib/family'
import { isAwaitingApproval } from '@/lib/profile-state'
import { getEntitlements, hasFeature } from '@/lib/db/club'
import GuardianInvites from '@/components/dashboard/GuardianInvites'
import FeatureUnavailable from '@/components/FeatureUnavailable'

type Row = { dep: Dependant; priv: PlayerPrivate | null }

const EMPTY_EDIT = { phone: '', email: '', emergency_contact_name: '', emergency_contact_phone: '', medical_notes: '', date_of_birth: '' }

export default function FamilyPage() {
  const w = useWords()
  const uid = useId()
  const router = useRouter()
  const { userId } = useSession()
  const { readOnly } = useClubStatus()
  const roTitle = readOnly ? READ_ONLY_HINT : undefined
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [guardianConsent, setGuardianConsent] = useState(false)
  const [addForm, setAddForm] = useState({ firstName: '', lastName: '', dateOfBirth: '', relationship: 'parent' as 'parent' | 'guardian' | 'other' })
  const [saving, setSaving] = useState(false)
  const [inviteFor, setInviteFor] = useState<string | null>(null)
  // null until known; existing children stay visible either way, only adding is gated (P3-4).
  const [juniorsOn, setJuniorsOn] = useState<boolean | null>(null)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteMessage, setInviteMessage] = useState<{ playerId: string; message: string } | null>(null)
  const [editFor, setEditFor] = useState<string | null>(null)
  const [editForm, setEditForm] = useState(EMPTY_EDIT)

  async function load() {
    try {
      const db = createBrowserDb()
      const deps = await listMyDependants(db)
      const privs = await listPlayerPrivate(db, deps.map(d => d.id))
      setRows(deps.map(dep => ({ dep, priv: privs.find(p => p.player_id === dep.id) ?? null })))
    } catch (e) {
      setError(toDbError(e).message)
    }
    setLoading(false)
  }

  useEffect(() => {
    if (!userId) { router.push('/login'); return }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
    load()
    getEntitlements(createBrowserDb()).then(e => setJuniorsOn(hasFeature(e, 'juniors'))).catch(() => setJuniorsOn(true))
  }, [userId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleAddDependent() {
    setError(null)
    const msg = validateDependentForm(addForm)
    if (msg) { setError(msg); return }
    if (!guardianConsent) { setError('Please give parent or guardian consent to add a child.'); return }
    setSaving(true)
    try {
      const db = createBrowserDb()
      const childId = await addDependant(db, {
        first_name: addForm.firstName.trim(), last_name: addForm.lastName.trim(),
        date_of_birth: addForm.dateOfBirth, relationship: addForm.relationship,
      })
      // POPIA evidence: guardian consent and the privacy notice, recorded against the child.
      await giveConsent(db, childId, 'guardian_consent', PRIVACY_NOTICE_VERSION)
      await giveConsent(db, childId, 'privacy_notice', PRIVACY_NOTICE_VERSION)
      setGuardianConsent(false)
      setAddForm({ firstName: '', lastName: '', dateOfBirth: '', relationship: 'parent' })
      setShowAddForm(false)
      await load()
    } catch (e) {
      setError(toDbError(e).message)
    }
    setSaving(false)
  }

  async function handleInviteClaim(playerId: string) {
    setError(null)
    try {
      await inviteDependantClaim(createBrowserDb(), playerId, inviteEmail.trim())
      setInviteMessage({ playerId, message: `Invite recorded for ${inviteEmail.trim()}. They can sign up with that email and claim this profile.` })
      setInviteFor(null)
      setInviteEmail('')
    } catch (e) {
      setError(toDbError(e).message)
    }
  }

  function openEdit(r: Row) {
    setEditFor(r.dep.id)
    setEditForm({
      phone: r.priv?.phone ?? '', email: r.priv?.email ?? '',
      emergency_contact_name: r.priv?.emergency_contact_name ?? '',
      emergency_contact_phone: r.priv?.emergency_contact_phone ?? '',
      medical_notes: r.priv?.medical_notes ?? '', date_of_birth: r.priv?.date_of_birth ?? '',
    })
  }

  async function handleSaveEdit(playerId: string) {
    setError(null)
    const patch = Object.fromEntries(Object.entries(editForm).map(([k, v]) => [k, v.trim() === '' ? null : v.trim()]))
    try {
      await updatePlayerPrivate(createBrowserDb(), playerId, patch)
      setEditFor(null)
      await load()
    } catch (e) {
      setError(toDbError(e).message)
    }
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ color: 'var(--muted)', fontSize: 14 }}>Loading…</div>
    </div>
  )

  return (
    <>
      <style>{`
        .fam-wrap { min-height: 100vh; padding: var(--nav-h, 64px) 0 60px; }
        .fam-hero {
          background: linear-gradient(180deg, rgb(var(--c-bg-deep)) 0%, rgb(var(--c-bg)) 100%);
          border-bottom: 1px solid var(--border);
          padding: 40px 0 36px; margin-bottom: 32px;
        }
        .fam-eyebrow {
          font-family: var(--font-display); font-size: 10px; font-weight: 700;
          letter-spacing: 0.25em; text-transform: uppercase; color: var(--accent-text);
          margin-bottom: 10px; display: flex; align-items: center; gap: 10px;
        }
        .fam-eyebrow::before { content:''; display:inline-block; width:20px; height:1px; background:var(--accent-text); }
        .fam-title {
          font-family: var(--font-display); font-size: clamp(26px,4vw,40px);
          font-weight: 800; color: rgb(var(--c-ink-strong)); letter-spacing: -0.02em; margin: 0 0 10px;
        }
        .fam-sub { font-size: 14px; color: var(--muted); line-height: 1.6; max-width: 520px; }
        .fam-body { max-width: 640px; margin: 0 auto; padding: 0 20px; }
        .fam-card {
          padding: 18px 20px; border-radius: 12px;
          border: 1px solid var(--border); background: rgb(var(--c-veil) / 0.02);
          margin-bottom: 12px;
        }
        .fam-card-head { display: flex; align-items: center; gap: 14px; }
        .fam-avatar {
          width: 40px; height: 40px; border-radius: 10px; flex-shrink: 0;
          background: var(--accent);
          display: flex; align-items: center; justify-content: center;
          font-family: var(--font-display); font-size: 14px; font-weight: 800; color: #fff;
        }
        .fam-name { font-weight: 600; font-size: 15px; color: var(--text); }
        .fam-meta { font-size: 12px; color: var(--muted); margin-top: 2px; }
        .fam-pill {
          margin-left: auto; padding: 4px 10px; border-radius: 999px;
          font-size: 11px; font-weight: 700; white-space: nowrap;
        }
        .fam-pill.managed { background: rgb(var(--c-blue-mid) / 0.12); border: 1px solid rgb(var(--c-blue-mid) / 0.3); color: rgb(var(--c-ink-soft)); }
        .fam-pill.claimable { background: rgb(var(--c-gold) / 0.12); border: 1px solid rgb(var(--c-gold) / 0.3); color: rgb(var(--c-amber)); }
        .fam-pill.claimed { background: rgb(var(--c-green) / 0.12); border: 1px solid rgb(var(--c-green) / 0.3); color: rgb(var(--c-green-soft)); }
        .fam-actions { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
        .fam-empty { padding: 40px 0; text-align: center; color: var(--muted); font-size: 14px; }
        .fam-add-form {
          margin-top: 16px; padding: 18px; border-radius: 12px;
          background: rgb(var(--c-blue-mid) / 0.06); border: 1px solid rgb(var(--c-blue-mid) / 0.24);
        }
        .fam-field { margin-bottom: 12px; }
        .fam-label {
          display: block; font-size: 11px; font-weight: 700; letter-spacing: 0.1em;
          text-transform: uppercase; color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k))); margin-bottom: 6px;
        }
        .fam-invite-msg {
          margin-top: 10px; padding: 10px 12px; border-radius: 8px; font-size: 12px;
          background: rgb(var(--c-sky) / 0.08); border: 1px solid rgb(var(--c-sky) / 0.24); color: var(--text);
          line-height: 1.5;
        }
      `}</style>

      <div className="fam-wrap">
        <div className="fam-hero">
          <div className="container">
            <div className="fam-eyebrow">Family</div>
            <h1 className="fam-title">Manage Dependents</h1>
            <p className="fam-sub">
              Add your children as dependents to submit their availability, confirm selection,
              and order kit/membership on their behalf.
            </p>
          </div>
        </div>

        <div className="fam-body">
          {juniorsOn && <GuardianInvites onAnswered={load} />}
          {error && (
            <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgb(var(--c-red) / 0.1)', border: '1px solid rgb(var(--c-red) / 0.3)', color: 'rgb(var(--c-red-soft))', fontSize: 13, marginBottom: 16 }}>
              {error}
            </div>
          )}

          {rows.length === 0 ? (
            <div className="fam-empty">You have no linked dependents yet.</div>
          ) : (
            rows.map(({ dep, priv }) => {
              const p = dep
              const initials = `${p.first_name[0]}${p.last_name[0]}`.toUpperCase()
              const dob = priv?.date_of_birth ?? null
              const ageStr = dob ? `${age(dob)} years old` : null
              const isClaimed = !!p.user_id
              const awaiting = isAwaitingApproval(p)
              const canClaim = isOldEnoughToClaim(dob)
              return (
                <div key={p.id} className="fam-card">
                  <div className="fam-card-head">
                    <div className="fam-avatar">{initials}</div>
                    <div>
                      <div className="fam-name">{p.first_name} {p.last_name}</div>
                      {ageStr && <div className="fam-meta">{ageStr}</div>}
                    </div>
                    <span className={`fam-pill ${awaiting ? 'claimable' : isClaimed ? 'claimed' : canClaim ? 'claimable' : 'managed'}`}>
                      {awaiting ? 'Awaiting approval' : isClaimed ? 'Self-managed' : canClaim ? 'Can claim own login' : 'Managed by you'}
                    </span>
                  </div>

                  {!isClaimed && (
                    <div className="fam-actions">
                      <button className="btn btn-ghost" style={{ fontSize: 12, padding: '6px 12px' }} disabled={readOnly} title={roTitle}
                        onClick={() => editFor === p.id ? setEditFor(null) : openEdit({ dep, priv })}>
                        {editFor === p.id ? 'Close details' : 'Edit details'}
                      </button>
                      {canClaim && (
                        <button className="btn btn-ghost" style={{ fontSize: 12, padding: '6px 12px' }} disabled={readOnly} title={roTitle}
                          onClick={() => setInviteFor(inviteFor === p.id ? null : p.id)}>
                          Invite to claim their own login
                        </button>
                      )}
                    </div>
                  )}

                  {inviteFor === p.id && (
                    <div className="fam-add-form">
                      <div className="fam-field">
                        <label className="fam-label" htmlFor={`${uid}-1`}>Their email address</label>
                        <input id={`${uid}-1`} className="input" style={{ width: '100%' }} type="email" value={inviteEmail}
                          onChange={e => setInviteEmail(e.target.value)} />
                      </div>
                      <button className="btn btn-primary" disabled={readOnly || !inviteEmail.trim()} title={roTitle} onClick={() => handleInviteClaim(p.id)}>Send invite</button>
                    </div>
                  )}

                  {editFor === p.id && (
                    <div className="fam-add-form">
                      {([
                        ['date_of_birth', 'Date of birth', 'date'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'],
                        ['emergency_contact_name', 'Emergency contact name', 'text'], ['emergency_contact_phone', 'Emergency contact phone', 'tel'],
                        ['medical_notes', 'Medical notes', 'text'],
                      ] as const).map(([k, label, type]) => (
                        <div className="fam-field" key={k}>
                          <label className="fam-label" htmlFor={`${uid}-edit-${k}`}>{label}</label>
                          <input id={`${uid}-edit-${k}`} className="input" style={{ width: '100%' }} type={type} value={editForm[k]}
                            onChange={e => setEditForm(f => ({ ...f, [k]: e.target.value }))} />
                        </div>
                      ))}
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button className="btn btn-primary" disabled={readOnly} title={roTitle} onClick={() => handleSaveEdit(p.id)}>Save</button>
                        <button className="btn btn-ghost" onClick={() => setEditFor(null)}>Cancel</button>
                      </div>
                    </div>
                  )}

                  {inviteMessage?.playerId === p.id && (
                    <div className="fam-invite-msg">{inviteMessage.message}</div>
                  )}
                </div>
              )
            })
          )}

          {showAddForm ? (
            <div className="fam-add-form">
              <div className="fam-field">
                <label className="fam-label" htmlFor={`${uid}-3`}>First Name *</label>
                <input id={`${uid}-3`} className="input" style={{ width: '100%' }} value={addForm.firstName}
                  onChange={e => setAddForm(f => ({ ...f, firstName: e.target.value }))} />
              </div>
              <div className="fam-field">
                <label className="fam-label" htmlFor={`${uid}-4`}>Last Name *</label>
                <input id={`${uid}-4`} className="input" style={{ width: '100%' }} value={addForm.lastName}
                  onChange={e => setAddForm(f => ({ ...f, lastName: e.target.value }))} />
              </div>
              <div className="fam-field">
                <label className="fam-label" htmlFor={`${uid}-5`}>Date of Birth *</label>
                <input id={`${uid}-5`} className="input" style={{ width: '100%' }} type="date" value={addForm.dateOfBirth}
                  onChange={e => setAddForm(f => ({ ...f, dateOfBirth: e.target.value }))} />
              </div>
              <div className="fam-field">
                <label className="fam-label" htmlFor={`${uid}-6`}>Your relationship</label>
                <select id={`${uid}-6`} className="select" style={{ width: '100%' }} value={addForm.relationship}
                  onChange={e => setAddForm(f => ({ ...f, relationship: e.target.value as 'parent' | 'guardian' | 'other' }))}>
                  <option value="parent">Parent</option>
                  <option value="guardian">Guardian</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <label className="fam-field" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="checkbox" checked={guardianConsent} onChange={e => setGuardianConsent(e.target.checked)}
                  style={{ width: 18, height: 18, marginTop: 2, accentColor: 'rgb(var(--c-blue-mid))' }} />
                <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                  {consentCopy(w.org).guardian_consent.help} I have read the <a href="/club/privacy" target="_blank" style={{ color: 'var(--accent-text)' }}>privacy notice</a>.
                </span>
              </label>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="btn btn-primary" disabled={saving || readOnly} title={roTitle} onClick={handleAddDependent}>
                  {saving ? 'Adding…' : 'Add Child'}
                </button>
                <button className="btn btn-ghost" onClick={() => setShowAddForm(false)}>Cancel</button>
              </div>
            </div>
          ) : juniorsOn === false ? (
            <div style={{ marginTop: 12 }}><FeatureUnavailable feature="juniors" /></div>
          ) : (
            <button className="btn btn-primary" style={{ marginTop: 12 }} disabled={readOnly || juniorsOn === null} title={roTitle} onClick={() => setShowAddForm(true)}>
              + Add Child
            </button>
          )}
        </div>
      </div>
    </>
  )
}
