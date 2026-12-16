// lib/learner-import.ts: reads a spreadsheet of learners (CSV, or cells pasted from Excel / Google Sheets) into rows an
// admin can check before import_learners. Pure; the database checks everything again.

export interface ImportRow {
  /** Line in the sheet, headings = 1. */
  line: number
  first_name: string
  last_name: string
  /** YYYY-MM-DD, or '' when missing or unreadable. */
  date_of_birth: string
  team_id: string | null
  team_name: string
  guardian_email: string
  /** Why the row cannot be imported. */
  problems: string[]
  /** Worth knowing, but no obstacle. */
  notes: string[]
}

export const MAX_ROWS = 500
export const SAMPLE_CSV = '﻿First name,Surname,Date of birth,Team,Guardian email\r\n'

type Team = { id: string; name: string; category: string }
type Column = 'first' | 'last' | 'dob' | 'team' | 'email'

const HEADINGS: Record<Column, string[]> = {
  first: ['firstname', 'name', 'givenname', 'forename', 'firstnames', 'names'],
  last: ['surname', 'lastname', 'familyname'],
  dob: ['dateofbirth', 'dob', 'birthdate', 'birthday', 'born'],
  team: ['team', 'squad', 'side'],
  email: ['guardianemail', 'parentemail', 'guardiansemail', 'parentsemail', 'guardianemailaddress', 'parentemailaddress', 'email', 'emailaddress'],
}
const LABELS: Record<Column, string> = { first: 'First name', last: 'Surname', dob: 'Date of birth', team: 'Team', email: 'Guardian email' }

/** Cells of a CSV (comma or semicolon) or of text copied from a spreadsheet (tabs). Quotes may hold separators and line breaks. */
export function parseSheet(text: string): string[][] {
  const src = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
  const head = src.replace(/"(?:[^"]|"")*"/g, '').split('\n').find((l) => l.trim()) ?? ''
  const sep = head.includes('\t') ? '\t' : head.split(';').length > head.split(',').length ? ';' : ','
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (src[i + 1] === '"') { cell += '"'; i++ } else quoted = false
    } else if (c === '"' && cell.trim() === '') { quoted = true; cell = '' }
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n') { rows.push([...row, cell]); row = []; cell = '' }
    else cell += c
  }
  if (cell !== '' || row.length > 0) rows.push([...row, cell])
  return rows.map((r) => r.map((x) => x.replace(/\s+/g, ' ').trim()))
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** YYYY-MM-DD, or null. Day comes before month; a two-digit year is refused (2014 or 1914?). */
export function readDate(value: string): string | null {
  const v = value.trim()
  let y: number, m: number, d: number
  let x = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(v)
  if (x) [y, m, d] = [+x[1], +x[2], +x[3]]
  else if ((x = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})(?: .*)?$/.exec(v))) [d, m, y] = [+x[1], +x[2], +x[3]]
  else if ((x = /^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/., ]+(\d{4})$/.exec(v))) [d, m, y] = [+x[1], MONTHS.indexOf(x[2].slice(0, 3).toLowerCase()) + 1, +x[3]]
  else return null
  const date = new Date(Date.UTC(y, m - 1, d))
  if (m < 1 || date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return date.toISOString().slice(0, 10)
}

/** "5 March 2012": the month in words, so a swapped day and month is easy to see. */
export function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

function isAdult(dob: string, today: string): boolean {
  return `${Number(dob.slice(0, 4)) + 18}${dob.slice(4)}` <= today
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
const same = (s: string) => s.toLowerCase().replace(/\s+/g, '')
const EMAIL = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/

/** `missing`: required headings that were not found (then there are no rows). `teams` null = squads are not used here and the column
 * is ignored. `today`: YYYY-MM-DD. */
export function readLearners(text: string, teams: Team[] | null, today: string): { rows: ImportRow[]; missing: string[] } {
  const sheet = parseSheet(text)
  const at = sheet.findIndex((r) => r.some(Boolean))
  if (at < 0) return { rows: [], missing: [] }
  const found = sheet[at].map(squash)
  const col = {} as Record<Column, number>
  for (const c of Object.keys(HEADINGS) as Column[]) {
    col[c] = HEADINGS[c].map((h) => found.indexOf(h)).find((i) => i >= 0) ?? -1
  }
  const missing = (['first', 'last', 'dob'] as const).filter((c) => col[c] < 0).map((c) => LABELS[c])
  if (missing.length > 0) return { rows: [], missing }

  const seen = new Map<string, { line: number; email: string }>()
  const rows: ImportRow[] = []
  sheet.forEach((r, i) => {
    if (i <= at || !r.some(Boolean)) return
    const get = (c: Column) => (col[c] < 0 ? '' : r[col[c]] ?? '')
    const problems: string[] = [], notes: string[] = []
    const first = get('first'), last = get('last'), email = get('email').toLowerCase(), teamName = teams ? get('team') : ''
    if (!first) problems.push('No first name')
    if (!last) problems.push('No surname')
    const dob = readDate(get('dob'))
    if (!dob) problems.push(get('dob') ? `Cannot read the date “${get('dob')}”: use 2012-03-05 or 5/3/2012 (day first)` : 'No date of birth')
    else if (dob > today || dob < '1900-01-01') problems.push('The date of birth cannot be right')
    const adult = !!dob && isAdult(dob, today)
    const matches = teamName && teams ? teams.filter((t) => same(t.name) === same(teamName)) : []
    const fitting = adult ? matches.filter((t) => t.category !== 'junior') : matches
    const team = fitting.length === 1 ? fitting[0] : null
    if (teamName && matches.length === 0) problems.push(`No team called “${teamName}”`)
    else if (teamName && fitting.length === 0) problems.push(`18 or older: cannot join the junior team ${teamName}`)
    else if (fitting.length > 1) problems.push(`More than one team is called “${teamName}”`)
    if (email && !EMAIL.test(email)) problems.push(`“${email}” is not an email address`)
    if (adult) notes.push('18 or older: added as an adult, no guardian needed')
    else if (dob && !email) notes.push('No guardian email: stays protected until you add one')
    if (first && last && dob) {
      const key = `${same(first)}|${same(last)}|${dob}`
      const before = seen.get(key)
      if (!before) seen.set(key, { line: i + 1, email })
      else if (email && before.email && email !== before.email) problems.push(`Same person as line ${before.line}, with another guardian email: keep one`)
      else { notes.push(`Same person as line ${before.line}`); before.email ||= email }
    }
    rows.push({ line: i + 1, first_name: first, last_name: last, date_of_birth: dob ?? '', team_id: team?.id ?? null, team_name: teamName, guardian_email: email, problems, notes })
  })
  return { rows, missing: [] }
}
