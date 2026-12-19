'use client'
import { useEffect, useRef, useState } from 'react'
import type { AgeBand } from '@/lib/age-groups'
import { getAgeSettings } from '@/lib/db/age-groups'
import { createBrowserDb } from '@/lib/supabase/browser'
import Link from 'next/link'
import { useClubStatus, useModules, useWords } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { coachesAreLimited, createTeam, deleteTeam, listCoaches, listTeams, mergeTeams, saveTeamCoaches, updateTeam, type TeamCoach, type TeamWithEntries } from '@/lib/db/club'

type Form = { name: string; short_name: string; category: string; age_group: string }
/** This browser's admin has said the teams are right. */
const REVIEWED = 'teams-reviewed'
const EMPTY: Form = { name: '', short_name: '', category: 'senior', age_group: '' }

const tidy = (s: string) => s.trim().replace(/\s+/g, ' ')
const matches = (n: number) => `${n} ${n === 1 ? 'match' : 'matches'}`
/** A league played every season is one line. */
const competitionNames = (t: TeamWithEntries) => [...new Set(t.entries.map(e => tidy(e.competition.name)))].sort((a, b) => a.localeCompare(b))

export default function AdminTeamsPage() {
  const w = useWords()
  const { readOnly } = useClubStatus()
  const squadsOn = moduleOn(useModules(), 'team_management')
  const [confirmDialog, confirm] = useConfirm()
  const [teams, setTeams] = useState<TeamWithEntries[]>([])
  const [bands, setBands] = useState<AgeBand[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const [mergeId, setMergeId] = useState<string | null>(null)
  const [intoId, setIntoId] = useState('')
  const [coaches, setCoaches] = useState<TeamCoach[]>([])
  const [limited, setLimited] = useState(false)
  const [coachesFor, setCoachesFor] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string[]>([])
  const [loaded, setLoaded] = useState(false)
  const [reviewed, setReviewed] = useState(() => typeof window !== 'undefined' && localStorage.getItem(REVIEWED) === '1')
  const nameField = useRef<HTMLInputElement>(null)

  // The form opens above the list: focusing it also scrolls to it.
  useEffect(() => { if (editId) nameField.current?.focus() }, [editId])

  useEffect(() => {
    const db = createBrowserDb()
    Promise.all([listTeams(db), getAgeSettings(db), listCoaches(db), coachesAreLimited(db)])
      .then(([rows, age, staff, limit]) => { setTeams(rows); setBands(age.bands); setCoaches(staff); setLimited(limit); setLoaded(true) })
      .catch(e => setError(toDbError(e).message))
      .finally(() => setLoading(false))
  }, [])

  /** Runs a change, then shows the list as the server has it. */
  async function run(change: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await change()
      // Done, whatever the reload says: an open form would invite a second try.
      setEditId(null)
      setMergeId(null)
      setCoachesFor(null)
      const db = createBrowserDb()
      const [rows, staff] = await Promise.all([listTeams(db), listCoaches(db)])
      setTeams(rows)
      setCoaches(staff)
    } catch (e) { setError(toDbError(e).message) }
    setBusy(false)
  }

  function startEdit(t: TeamWithEntries | null) {
    setForm(t ? { name: t.name, short_name: t.short_name ?? '', category: t.category, age_group: t.age_group ?? '' } : EMPTY)
    setEditId(t ? t.id : 'new')
    setMergeId(null)
    setCoachesFor(null)
    setError(null)
  }

  async function save() {
    const name = tidy(form.name)
    if (!name) { setError('A team needs a name.'); return }
    if (teams.some(t => t.id !== editId && t.category === form.category && tidy(t.name).toLowerCase() === name.toLowerCase())) {
      setError(`There is already a ${form.category} team called ${name}. To combine two teams, use Merge.`)
      return
    }
    const input = { name, short_name: tidy(form.short_name) || null, category: form.category, age_group: form.age_group || null }
    const db = createBrowserDb()
    await run(() => editId === 'new' ? createTeam(db, { ...input, is_active: true }) : updateTeam(db, editId!, input))
  }

  async function merge(from: TeamWithEntries) {
    const into = teams.find(t => t.id === intoId)
    if (!into) return
    const ok = await confirm({
      message: `Move ${matches(from.matchCount)} from ${from.name} to ${into.name} and remove ${from.name}? Scores and statistics stay the same. Anyone who added the ${from.name} calendar to their phone must subscribe again from ${into.name}’s page. This cannot be undone.`,
      confirmLabel: 'Merge teams', danger: true,
    })
    if (ok) await run(() => mergeTeams(createBrowserDb(), from.id, into.id))
  }

  async function remove(t: TeamWithEntries) {
    if (await confirm({ message: `Delete ${t.name}?`, confirmLabel: 'Delete', danger: true })) await run(() => deleteTeam(createBrowserDb(), t.id))
  }

  const editing = teams.find(t => t.id === editId)
  const set = (patch: Partial<Form>) => setForm(f => ({ ...f, ...patch }))
  const blocked = { disabled: readOnly || busy, title: readOnly ? READ_ONLY_HINT : undefined }
  const coachesOf = (id: string) => coaches.filter(c => c.team_ids.includes(id))
  const without = limited ? coaches.filter(c => !c.team_ids.length) : []
  const needsReview = ['senior', 'junior'].some(c => teams.filter(t => t.is_active && t.category === c).length > 1)

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <style>{`
        .team-grid { display: grid; grid-template-columns: 1fr; gap: 12px; margin-bottom: 12px; }
        @media (min-width: 640px) { .team-grid { grid-template-columns: 1fr 1fr; } }
        .team-grid label, .team-merge label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
        .team-field { width: 100%; padding: 8px 12px; min-height: 44px; background: var(--surface); border: 1px solid var(--border); border-radius: 4px; color: var(--text); font-size: 16px; }
        .team-scroll { overflow-x: auto; }
        @media (max-width: 767px) {
          .team-scroll thead { display: none; }
          .team-scroll .table, .team-scroll tbody, .team-scroll tr, .team-scroll td { display: block; width: 100%; }
          .team-scroll tr { padding: 12px; margin-bottom: 12px; border: 1px solid var(--border); border-radius: 4px; }
          .team-scroll td { padding: 4px 0; border: 0; }
          .team-scroll td:empty { display: none; }
          .team-actions .btn { min-height: 44px; font-size: 14px; }
        }
        .team-actions { display: flex; gap: 8px; flex-wrap: wrap; }
        .team-actions .btn { font-size: 12px; padding: 4px 10px; }
        .team-panel { background: var(--panel); border: 1px solid var(--border); border-radius: 4px; padding: 20px; margin-bottom: 20px; }
      `}</style>
      {confirmDialog}
      <div className="page-hero"><div className="container"><div className="section-label">Admin</div><h1>Teams</h1></div></div>

      <div className="container" style={{ paddingTop: 32, maxWidth: 900 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
          <p style={{ color: 'var(--muted)', fontSize: 14, margin: 0 }}>The sides your {w.org} puts out. Every match is played by one of them.</p>
          <button className="btn btn-primary" onClick={() => startEdit(null)} {...blocked}>+ Add team</button>
        </div>

        {needsReview && !reviewed && (
          <div className="team-panel" data-testid="review-teams" style={{ fontSize: 14 }}>
            <strong>Review your teams.</strong> Older matches were sorted into teams by competition name. If two of these are really the
            same side, such as its league and its cup, merge them. Scores and statistics do not change.
            <div style={{ marginTop: 10 }}>
              <button className="btn btn-ghost" style={{ fontSize: 12 }} onClick={() => { localStorage.setItem(REVIEWED, '1'); setReviewed(true) }}>These are right</button>
            </div>
          </div>
        )}
        {without.length > 0 && (
          <div className="team-panel" data-testid="coaches-without-team" style={{ fontSize: 14 }}>
            <strong>{without.map(c => c.name).join(', ')}</strong> {without.length === 1 ? 'coaches' : 'coach'} no team yet. Your {w.org} limits coaches
            to their own teams, so {without.length === 1 ? 'this coach' : 'these coaches'} cannot do anything until you choose their team. Use Coaches next to a team.
          </div>
        )}
        {error && <p role="alert" style={{ color: 'var(--red)', fontSize: 14, marginBottom: 16 }}>{error}</p>}

        {editId && (
          <div className="team-panel">
            <div className="team-grid">
              <label>Team name *<input ref={nameField} className="team-field" value={form.name} maxLength={60} onChange={e => set({ name: e.target.value })} /></label>
              <label>Short name<input className="team-field" value={form.short_name} maxLength={20} onChange={e => set({ short_name: e.target.value })} /></label>
              <label>Senior or junior
                <select className="team-field" value={form.category} onChange={e => set({ category: e.target.value })}>
                  <option value="senior">Senior</option>
                  <option value="junior">Junior</option>
                </select>
              </label>
              <label>Age group
                <select className="team-field" value={form.age_group} onChange={e => set({ age_group: e.target.value })}>
                  <option value="">Any age group</option>
                  {bands.map(b => <option key={b.label} value={b.label}>{b.label} (under {b.under})</option>)}
                  {form.age_group && !bands.some(b => b.label === form.age_group) && (
                    <option value={form.age_group}>{form.age_group} (no longer in settings)</option>
                  )}
                </select>
              </label>
            </div>
            {editing && editing.category !== form.category && editing.matchCount > 0 && (
              <p style={{ fontSize: 13, color: 'var(--muted)' }}>
                The statistics of its {matches(editing.matchCount)} will move to {form.category} cricket.
              </p>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn btn-ghost" onClick={() => setEditId(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={save} {...blocked}>Save</button>
            </div>
          </div>
        )}

        {loading ? <p style={{ color: 'var(--muted)' }}>Loading...</p> : !loaded ? null : teams.length === 0 ? (
          <p style={{ color: 'var(--muted)', textAlign: 'center', padding: '40px 0' }}>No teams yet. Add the first one to start making fixtures.</p>
        ) : (
          <div className="team-scroll">
            <table className="table table-stack">
              <thead><tr><th>Team</th><th>Plays</th><th>Competitions</th><th>Matches</th><th></th></tr></thead>
              <tbody>
                {teams.map(t => (
                  <tr key={t.id} style={t.is_active ? undefined : { opacity: 0.6 }}>
                    <td><span style={{ fontWeight: 600 }}>{t.name}</span>{!t.is_active && <span className="badge badge-muted" style={{ marginLeft: 8 }}>Retired</span>}
                      {coachesOf(t.id).length > 0 && <div data-testid="team-coaches" style={{ color: 'var(--muted)', fontSize: 13 }}>Coached by {coachesOf(t.id).map(c => c.name).join(', ')}</div>}</td>
                    <td><span className={`badge ${t.category === 'junior' ? 'badge-green' : 'badge-blue'}`}>{t.category === 'junior' ? 'Junior' : 'Senior'}{t.age_group ? ` · ${t.age_group}` : ''}</span></td>
                    <td style={{ color: 'var(--muted)', fontSize: 13 }}>{competitionNames(t).map(n => <div key={n}>{n}</div>)}</td>
                    <td style={{ color: 'var(--muted)', fontSize: 13 }}>{matches(t.matchCount)}</td>
                    <td>
                      {mergeId === t.id ? (
                        <div className="team-merge">
                          <label>Merge {t.name} into
                            <select className="team-field" value={intoId} onChange={e => setIntoId(e.target.value)}>
                              <option value="">Choose a team</option>
                              {teams.filter(o => o.id !== t.id && o.category === t.category).map(o => <option key={o.id} value={o.id}>{o.name}{o.is_active ? '' : ' (retired)'}</option>)}
                            </select>
                          </label>
                          <div className="team-actions" style={{ marginTop: 8 }}>
                            <button className="btn btn-ghost" onClick={() => setMergeId(null)}>Cancel</button>
                            <button className="btn btn-primary" onClick={() => merge(t)} disabled={!intoId || blocked.disabled} title={blocked.title}>Merge</button>
                          </div>
                        </div>
                      ) : coachesFor === t.id ? (
                        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                          <legend style={{ fontSize: 12, color: 'var(--muted)', padding: 0 }}>Coaches of {t.name}</legend>
                          {coaches.length === 0 && <p style={{ fontSize: 13, color: 'var(--muted)' }}>Nobody has the coach role yet. Give it under <Link href="/admin/users">Users</Link>.</p>}
                          {coaches.map(c => (
                            <label key={c.user_id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 14, cursor: 'pointer', overflowWrap: 'anywhere' }}>
                              <input type="checkbox" checked={chosen.includes(c.user_id)}
                                onChange={() => setChosen(v => v.includes(c.user_id) ? v.filter(x => x !== c.user_id) : [...v, c.user_id])} />
                              {c.name}
                            </label>
                          ))}
                          {!limited && coaches.length > 0 && (
                            <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 0' }}>For now every coach can work with every team. You can limit them to their own under <Link href="/admin/settings">Settings</Link>.</p>
                          )}
                          <div className="team-actions" style={{ marginTop: 8 }}>
                            <button className="btn btn-ghost" onClick={() => setCoachesFor(null)}>Cancel</button>
                            <button className="btn btn-primary" onClick={() => run(() => saveTeamCoaches(createBrowserDb(), t.id, chosen, coachesOf(t.id).map(c => c.user_id)))} {...blocked}>Save coaches</button>
                          </div>
                        </fieldset>
                      ) : (
                        <div className="team-actions">
                          <button className="btn btn-ghost" aria-label={`Edit ${t.name}`} onClick={() => startEdit(t)} {...blocked}>Edit</button>
                          <button className="btn btn-ghost" aria-label={`Coaches of ${t.name}`}
                            onClick={() => { setCoachesFor(t.id); setChosen(coachesOf(t.id).map(c => c.user_id)); setMergeId(null); setEditId(null); setError(null) }} {...blocked}>Coaches</button>
                          {squadsOn && t.is_active && <Link className="btn btn-ghost" aria-label={`Squad of ${t.name}`} href={`/admin/squads?team=${t.id}`}>Squad</Link>}
                          {teams.some(o => o.id !== t.id && o.category === t.category) && (
                            <button className="btn btn-ghost" aria-label={`Merge ${t.name}`} onClick={() => { setMergeId(t.id); setIntoId(''); setEditId(null); setCoachesFor(null) }} {...blocked}>Merge</button>
                          )}
                          <button className="btn btn-ghost" aria-label={`${t.is_active ? 'Retire' : 'Bring back'} ${t.name}`}
                            onClick={() => run(() => updateTeam(createBrowserDb(), t.id, { is_active: !t.is_active }))} {...blocked}>{t.is_active ? 'Retire' : 'Bring back'}</button>
                          {t.matchCount === 0 && <button className="btn btn-ghost" aria-label={`Delete ${t.name}`} onClick={() => remove(t)} {...blocked}>Delete</button>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
