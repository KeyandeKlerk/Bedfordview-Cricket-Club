'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useClubStatus, useModules, useWords } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { listSeasons, listTeams, type Season, type TeamWithEntries } from '@/lib/db/club'
import { toDbError } from '@/lib/db/errors'
import { importLearners, type ImportResult } from '@/lib/db/people'
import { longDate, MAX_ROWS, readLearners, SAMPLE_CSV } from '@/lib/learner-import'
import { moduleOn } from '@/lib/modules'
import { createBrowserDb } from '@/lib/supabase/browser'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export default function LearnerImportPage() {
  const w = useWords()
  const { readOnly } = useClubStatus()
  const squadsOn = moduleOn(useModules(), 'team_management')
  const [lists, setLists] = useState<{ seasons: Season[]; teams: TeamWithEntries[] } | null>(null)
  const [seasonId, setSeasonId] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const busy = useRef(false)

  useEffect(() => {
    const db = createBrowserDb()
    Promise.all([listSeasons(db), listTeams(db)]).then(([seasons, teams]) => {
      setLists({ seasons, teams: teams.filter((t) => t.is_active) })
      setSeasonId((seasons.find((s) => s.is_active) ?? seasons[0])?.id ?? '')
    }).catch((e) => setError(toDbError(e).message))
  }, [])

  const { rows, missing } = useMemo(() => {
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    return readLearners(text, squadsOn ? lists?.teams ?? [] : null, today)
  }, [text, lists, squadsOn])
  const bad = rows.filter((r) => r.problems.length > 0).length
  const needsSeason = rows.some((r) => r.team_id) && !seasonId
  const ready = rows.length > 0 && rows.length <= MAX_ROWS && bad === 0 && !needsSeason

  async function readFile(file: File | undefined) {
    if (!file) return
    setResult(null)
    setError(null)
    if (/\.(xlsx?|ods|numbers)$/i.test(file.name)) { setError('This is an Excel file. Save it as CSV first, or copy the cells and paste them below.'); return }
    if (file.size > 2_000_000) { setError('This file is too large (2 MB at most).'); return }
    const bytes = await file.arrayBuffer()
    // "Unicode text" from Excel is UTF-16.
    const head = new Uint8Array(bytes.slice(0, 2))
    if (head[0] === 0xff && head[1] === 0xfe) { setText(new TextDecoder('utf-16le').decode(bytes)); return }
    // Excel on Windows may still save CSV in its old encoding: names with accents would otherwise arrive broken.
    try { setText(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) } catch { setText(new TextDecoder('windows-1252').decode(bytes)) }
  }

  async function save() {
    if (busy.current || !ready) return
    busy.current = true
    setSaving(true)
    setError(null)
    try {
      setResult(await importLearners(createBrowserDb(), seasonId || null, rows.map((r) => ({
        first_name: r.first_name, last_name: r.last_name, date_of_birth: r.date_of_birth, team_id: r.team_id, guardian_email: r.guardian_email || null,
      }))))
      setText('')
    } catch (e) {
      setError(`${toDbError(e).message} Nothing was imported.`)
    }
    busy.current = false
    setSaving(false)
  }

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <style>{`
        .li-panel { background: var(--panel); border: 1px solid var(--border); border-radius: 6px; padding: 16px; margin-bottom: 16px; }
        .li-in { width: 100%; min-height: 44px; padding: 8px 12px; background: var(--surface); border: 1px solid var(--border); border-radius: 4px; color: var(--text); font-size: 16px; box-sizing: border-box; }
        .li-label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
        .li-scroll { overflow-x: auto; }
        .li-table { width: 100%; border-collapse: collapse; font-size: 14px; }
        .li-table th, .li-table td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); vertical-align: top; }
        .li-table th { font-size: 12px; color: var(--muted); }
        .li-bad { background: rgb(var(--c-red) / 0.08); }
      `}</style>
      <div className="page-hero"><div className="container">
        <div className="section-label"><Link href="/admin/players">{w.People}</Link></div>
        <h1>Import {w.People}</h1>
        <p style={{ marginTop: 12, fontSize: 15 }}>Add {w.people}{squadsOn ? ' and their teams' : ''} from a spreadsheet.</p>
      </div></div>

      <div className="container" style={{ maxWidth: 900, paddingTop: 32 }}>
        {result && (
          <div className="li-panel" role="status" style={{ borderColor: 'rgb(var(--c-green) / 0.5)' }}>
            <strong style={{ color: 'rgb(var(--c-green-bright))' }}>Imported.</strong>
            <ul style={{ margin: '8px 0 12px', paddingLeft: 20, lineHeight: 1.7 }}>
              <li>{plural(result.added, `new ${w.person}`, `new ${w.people}`)} added{result.matched > 0 ? `, ${result.matched} already here` : ''}</li>
              {result.squads > 0 && <li>{plural(result.squads, 'place', 'places')} in a squad filled</li>}
              <li>{plural(result.invited, 'guardian invitation', 'guardian invitations')} recorded, {plural(result.emailed, 'email', 'emails')} sent</li>
            </ul>
            {result.invited > 0 && result.emailed === 0 && <p style={{ color: 'var(--amber, rgb(var(--c-amber)))', fontSize: 14 }}>No emails went out: email is not set up here. Guardians can still sign up with the address you gave and confirm on their dashboard.</p>}
            <Link href="/admin/players/guardians" className="btn btn-primary">See who still has to agree</Link>
          </div>
        )}

        <section className="li-panel" aria-label="The spreadsheet">
          <p style={{ marginTop: 0, fontSize: 14, lineHeight: 1.6 }}>
            The first line has the headings <strong>First name</strong>, <strong>Surname</strong> and <strong>Date of birth</strong>
            {squadsOn && <>, and if you like <strong>Team</strong></>} and <strong>Guardian email</strong>. The guardian gets an email to agree;
            until then visitors see “Junior player” instead of the child’s name.
          </p>
          <p style={{ fontSize: 14 }}>
            <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE_CSV)}`} download="learners.csv" style={{ color: 'var(--accent-text)' }}>Download an empty sheet with these headings</a>
          </p>
          {squadsOn && lists && lists.seasons.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <label className="li-label" htmlFor="li-season">Season for the teams</label>
              <select id="li-season" className="li-in" value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
                {lists.seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}
          <label className="li-label" htmlFor="li-file">Choose a CSV file (in Excel: Save As, CSV)</label>
          <input id="li-file" type="file" accept=".csv,.txt,.tsv,text/csv" className="li-in" disabled={saving || !lists} onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = '' }} />
          <label className="li-label" htmlFor="li-text" style={{ marginTop: 14 }}>or copy the cells in Excel or Google Sheets and paste them here</label>
          <textarea id="li-text" className="li-in" rows={5} value={text} disabled={saving || !lists} spellCheck={false}
            onChange={(e) => { setText(e.target.value); setResult(null); setError(null) }} style={{ fontFamily: 'monospace', whiteSpace: 'pre', overflowX: 'auto' }} />
          {missing.length > 0 && <p role="alert" style={{ color: 'var(--red)', fontSize: 14 }}>These headings are missing: {missing.join(', ')}.</p>}
        </section>

        {rows.length > 0 && (
          <section className="li-panel" aria-label="Check before importing">
            <strong>{plural(rows.length, 'row', 'rows')}{bad > 0 && <span style={{ color: 'var(--red)' }}> · {plural(bad, 'row needs', 'rows need')} fixing</span>}</strong>
            {rows.length > MAX_ROWS && <p style={{ color: 'var(--red)', fontSize: 14 }}>Import at most {MAX_ROWS} rows at a time.</p>}
            {needsSeason && <p style={{ color: 'var(--red)', fontSize: 14 }}>Add a season first: squads belong to one.</p>}
            <div className="li-scroll" tabIndex={0} role="region" aria-label="Rows" style={{ maxHeight: 480, overflowY: 'auto', marginTop: 10 }}>
              <table className="li-table">
                <thead><tr><th>Line</th><th>Name</th><th>Born</th>{squadsOn && <th>Team</th>}<th>Guardian</th></tr></thead>
                <tbody>
                  {/* Rows that need fixing first; the rest in the sheet's order. */}
                  {[...rows].sort((a, b) => Number(b.problems.length > 0) - Number(a.problems.length > 0)).slice(0, MAX_ROWS).map((r) => (
                    <tr key={r.line} className={r.problems.length > 0 ? 'li-bad' : undefined}>
                      <td>{r.line}</td>
                      <td>
                        {r.first_name} {r.last_name}
                        {r.problems.map((p) => <div key={p} style={{ color: 'var(--red)', fontSize: 13 }}>{p}</div>)}
                        {r.notes.map((n) => <div key={n} style={{ color: 'var(--muted)', fontSize: 12 }}>{n}</div>)}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{r.date_of_birth && longDate(r.date_of_birth)}</td>
                      {squadsOn && <td>{r.team_name}</td>}
                      <td>{r.guardian_email}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {error && <div role="alert" style={{ color: 'var(--red)', margin: '16px 0', fontSize: 14 }}>{error}</div>}
        {rows.length > 0 && (
          <button className="btn btn-primary" onClick={save} disabled={!ready || saving || readOnly} title={readOnly ? READ_ONLY_HINT : undefined}
            style={{ width: '100%', justifyContent: 'center', padding: 14, fontSize: 16 }}>
            {saving ? 'Importing…' : bad > 0 ? 'Fix the marked rows first' : `Import ${plural(rows.length, 'row', 'rows')}`}
          </button>
        )}
      </div>
    </div>
  )
}
