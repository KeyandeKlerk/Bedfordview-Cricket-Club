'use client'
import type { AgeBand } from '@/lib/age-groups'
import { getAgeSettings } from '@/lib/db/age-groups'
import { useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useWords } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { createCompetition, listCompetitions, listSeasons, updateCompetition } from '@/lib/db/club'
import type { Database } from '@/lib/database.types'

type CompetitionType = Database['public']['Enums']['competition_type']
type MatchFormat = Database['public']['Enums']['match_format']

interface Season { id: string; name: string; is_active: boolean }
interface Competition {
  id: string
  name: string
  season_id: string
  type: CompetitionType
  overs_per_innings: number
  xi_size: number
  last_man_stands: boolean
  free_hit_on_no_ball: boolean
  max_overs_per_bowler: number | null
  match_format: MatchFormat
  is_active: boolean
  category: 'senior' | 'junior'
  age_group: string | null
}

const FORMATS: MatchFormat[] = ['t20', 'odi', 'test', 'hundred', 'club']
const TYPES: CompetitionType[] = ['league', 'cup', 'friendly', 'tour']

export default function AdminCompetitionsPage() {
  const w = useWords()
  const [seasons, setSeasons]             = useState<Season[]>([])
  const [competitions, setCompetitions]   = useState<Competition[]>([])
  const [filterSeason, setFilterSeason]   = useState('')
  const [loading, setLoading]             = useState(true)
  const [editId, setEditId]               = useState<string | null>(null)
  const [form, setForm]                   = useState({
    name: '', season_id: '', type: 'league', overs_per_innings: '20', match_format: 'club', category: 'senior', age_group: '',
    xi_size: '11', last_man_stands: false, free_hit_on_no_ball: true, max_overs_per_bowler: '',
  })
  const [saving, setSaving]   = useState(false)
  const [error, setError]     = useState<string | null>(null)
  const { readOnly } = useClubStatus()
  const [bands, setBands] = useState<AgeBand[]>([])

  useEffect(() => {
    async function load() {
      try {
        const db = createBrowserDb()
        const [s, c] = await Promise.all([listSeasons(db), listCompetitions(db)])
        setSeasons(s)
        const active = s.find(x => x.is_active)
        if (active) setFilterSeason(active.id)
        setCompetitions(c as Competition[])
        setBands((await getAgeSettings(db)).bands)
      } catch (e) { setError(toDbError(e).message) }
      setLoading(false)
    }
    load()
  }, [])

  function startEdit(c: Competition | null) {
    if (!c) {
      const active = seasons.find(s => s.is_active)
      setForm({ name: '', season_id: active?.id ?? '', type: 'league', overs_per_innings: '20', match_format: 'club', category: 'senior', age_group: '',
        xi_size: '11', last_man_stands: false, free_hit_on_no_ball: true, max_overs_per_bowler: '' })
      setEditId('new')
    } else {
      setForm({
        name: c.name, season_id: c.season_id, type: c.type as string,
        overs_per_innings: String(c.overs_per_innings), match_format: c.match_format as string,
        category: c.category ?? 'senior', age_group: c.age_group ?? '',
        xi_size: String(c.xi_size ?? 11), last_man_stands: !!c.last_man_stands,
        free_hit_on_no_ball: c.free_hit_on_no_ball !== false,
        max_overs_per_bowler: c.max_overs_per_bowler != null ? String(c.max_overs_per_bowler) : '',
      })
      setEditId(c.id)
    }
    setError(null)
  }

  async function handleSave() {
    if (!form.name.trim() || !form.season_id) { setError('Name and season are required.'); return }
    const xi = parseInt(form.xi_size)
    if (!(xi >= 2 && xi <= 15)) { setError('Players per side must be between 2 and 15.'); return }
    const maxOvers = form.max_overs_per_bowler.trim() === '' ? null : parseInt(form.max_overs_per_bowler)
    if (maxOvers !== null && !(maxOvers > 0)) { setError('Max overs per bowler must be a positive number (or blank for no limit).'); return }
    setSaving(true); setError(null)
    const payload = {
      name: form.name.trim(),
      season_id: form.season_id,
      type: form.type as CompetitionType,
      overs_per_innings: parseInt(form.overs_per_innings) || 20,
      xi_size: xi,
      last_man_stands: form.last_man_stands,
      free_hit_on_no_ball: form.free_hit_on_no_ball,
      max_overs_per_bowler: maxOvers,
      match_format: form.match_format as MatchFormat,
      category: form.category,
      age_group: form.age_group || null,
    }
    const db = createBrowserDb()
    try {
      if (editId === 'new') {
        const data = await createCompetition(db, { ...payload, is_active: true })
        setCompetitions(prev => [...prev, data as Competition].sort((a, b) => a.name.localeCompare(b.name)))
      } else {
        await updateCompetition(db, editId!, payload)
        setCompetitions(prev => prev.map(c => c.id === editId ? { ...c, ...payload, category: payload.category as 'senior' | 'junior' } : c))
      }
      setEditId(null)
    } catch (e) { setError(toDbError(e).message) }
    setSaving(false)
  }

  async function toggleActive(c: Competition) {
    try {
      await updateCompetition(createBrowserDb(), c.id, { is_active: !c.is_active })
      setCompetitions(prev => prev.map(x => x.id === c.id ? { ...x, is_active: !c.is_active } : x))
    } catch (e) { setError(toDbError(e).message) }
  }

  const f = (k: keyof typeof form, v: string) => setForm(p => ({ ...p, [k]: v }))
  const visible = competitions.filter(c => !filterSeason || c.season_id === filterSeason)
  const seasonName = (id: string) => seasons.find(s => s.id === id)?.name ?? '—'

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <style>{`
        .comp-form-grid { display: grid; grid-template-columns: 1fr; gap: 10px; margin-bottom: 12px; }
        @media (min-width: 640px) {
          .comp-form-grid { grid-template-columns: 1fr 1fr; }
        }
        .comp-table-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
        .comp-table-scroll .table { min-width: 560px; }
      `}</style>
      <div className="page-hero">
        <div className="container">
          <div className="section-label">Admin</div>
          <h1>Competitions</h1>
        </div>
      </div>

      <div className="container" style={{ paddingTop: 32, maxWidth: 800 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
          <select
            style={inputStyle}
            value={filterSeason}
            onChange={e => setFilterSeason(e.target.value)}
          >
            <option value="">All seasons</option>
            {seasons.map(s => <option key={s.id} value={s.id}>{s.name}{s.is_active ? ' (active)' : ''}</option>)}
          </select>
          <button className="btn btn-primary" onClick={() => startEdit(null)} disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>+ Add Competition</button>
        </div>

        {editId && (
          <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 4, padding: 24, marginBottom: 24 }}>
            <h3 style={{ fontFamily: 'var(--font-display)', fontWeight: 800, textTransform: 'uppercase', marginBottom: 16 }}>
              {editId === 'new' ? 'New Competition' : 'Edit Competition'}
            </h3>
            <div className="comp-form-grid">
              <input style={inputStyle} aria-label="Competition name" placeholder="Competition name *" value={form.name} onChange={e => f('name', e.target.value)} />
              <select style={inputStyle} value={form.season_id} onChange={e => f('season_id', e.target.value)}>
                <option value="">Select season *</option>
                {seasons.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select style={inputStyle} value={form.category} onChange={e => f('category', e.target.value)}>
                <option value="senior">Senior</option>
                <option value="junior">Junior</option>
              </select>
              <select style={inputStyle} aria-label="Age group" value={form.age_group} onChange={e => f('age_group', e.target.value)}>
                <option value="">Any age group</option>
                {bands.map(b => <option key={b.label} value={b.label}>{b.label} (under {b.under})</option>)}
                {form.age_group && !bands.some(b => b.label === form.age_group) && (
                  <option value={form.age_group}>{form.age_group} (no longer in settings)</option>
                )}
              </select>
              <select style={inputStyle} value={form.type} onChange={e => f('type', e.target.value)}>
                {TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <select style={inputStyle} value={form.match_format} onChange={e => f('match_format', e.target.value)}>
                {FORMATS.map(t => <option key={t} value={t}>{t === 'club' ? w.formatLabel : t}</option>)}
              </select>
              <input
                style={inputStyle}
                type="number"
                aria-label="Overs per innings" placeholder="Overs per innings"
                value={form.overs_per_innings}
                onChange={e => f('overs_per_innings', e.target.value)}
                min={1} max={100}
              />
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
                Players per side
                <input style={inputStyle} type="number" aria-label="Players per side" value={form.xi_size}
                  onChange={e => f('xi_size', e.target.value)} min={2} max={15} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
                Max overs per bowler
                <input style={inputStyle} type="number" aria-label="Max overs per bowler" placeholder="No limit"
                  value={form.max_overs_per_bowler} onChange={e => f('max_overs_per_bowler', e.target.value)} min={1} />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, minHeight: 44 }}>
                <input type="checkbox" checked={form.last_man_stands}
                  onChange={e => setForm(prev => ({ ...prev, last_man_stands: e.target.checked }))} />
                Last man stands
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, minHeight: 44 }}>
                <input type="checkbox" checked={form.free_hit_on_no_ball}
                  onChange={e => setForm(prev => ({ ...prev, free_hit_on_no_ball: e.target.checked }))} />
                Free hit after no-ball
              </label>
            </div>
            {error && <p style={{ color: 'var(--red)', fontSize: 13, marginBottom: 8 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn btn-ghost" onClick={() => setEditId(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving || readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>{saving ? 'Saving...' : 'Save'}</button>
            </div>
          </div>
        )}

        {loading ? (
          <div style={{ color: 'var(--muted)' }}>Loading...</div>
        ) : visible.length === 0 ? (
          <div style={{ color: 'var(--muted)', textAlign: 'center', padding: '40px 0' }}>
            No competitions{filterSeason ? ' for this season' : ''}.
          </div>
        ) : (
          <div className="comp-table-scroll">
            <table className="table table-stack">
              <thead>
                <tr><th>Competition</th><th>Season</th><th>Team</th><th>Format</th><th>Overs</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {visible.map(c => (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 600 }}>{c.name}</td>
                    <td style={{ color: 'var(--muted)', fontSize: 13 }}>{seasonName(c.season_id)}</td>
                    <td>
                      <span className={`badge ${c.category === 'junior' ? 'badge-green' : 'badge-blue'}`} style={{ fontSize: 11 }}>
                        {c.category === 'junior' ? 'Junior' : 'Senior'}{c.age_group ? ` · ${c.age_group}` : ''}
                      </span>
                    </td>
                    <td style={{ color: 'var(--muted)', fontSize: 13 }}>
                      {c.match_format === 'club' ? w.formatLabel : c.match_format} · {c.type}{c.free_hit_on_no_ball === false ? ' · no free hits' : ''}
                    </td>
                    <td style={{ color: 'var(--muted)' }} data-label="Overs">{c.overs_per_innings}</td>
                    <td>
                      <span className={`badge ${c.is_active ? 'badge-lime' : 'badge-muted'}`}>
                        {c.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button className="btn btn-ghost" onClick={() => startEdit(c)} disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined} style={{ fontSize: 12, padding: '4px 10px' }}>Edit</button>
                        <button className="btn btn-ghost" onClick={() => toggleActive(c)} disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined} style={{ fontSize: 12, padding: '4px 10px' }}>
                          {c.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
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

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '8px 12px',
  background: 'var(--surface)', border: '1px solid var(--border)',
  borderRadius: 4, color: 'var(--text)', fontSize: 14,
}
