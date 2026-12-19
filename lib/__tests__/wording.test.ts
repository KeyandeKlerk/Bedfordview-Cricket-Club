import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { wordsFor } from '../wording'

it('a school has its own words; anything else is a club', () => {
  expect(wordsFor('school')).toMatchObject({ org: 'school', person: 'learner', People: 'Learners', join: 'Sign Up' })
  for (const t of ['club', 'gym', null, undefined]) expect(wordsFor(t)).toMatchObject({ type: 'club', org: 'club', person: 'player', join: 'Join the Club' })
})

// Fixed "club" text a school would read. Use getWords() / useWords(), or neutral words ("us", "here", "an admin").
const ALLOWED: Record<string, RegExp> = {
  'lib/wording.ts': /./,
  'app/_home/About.tsx': /competitive cricket club/,
  'app/admin/settings/page.tsx': /A club<|e\.g\. Riverside Cricket Club/,
  'app/admin/opponents/page.tsx': /e\.g\. Wanderers Cricket Club/,
}
const FALLBACK_NAME = /'Cricket Club'|\|\| 'Club'|\|\| 'The club'/

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sources(p)
    return /\.tsx?$/.test(e.name) && !/\.test\.|database\.types/.test(e.name) ? [p] : []
  })
}

it('no screen says "club" to a school', () => {
  const found: string[] = []
  for (const f of ['app', 'components', 'lib'].flatMap(sources)) {
    const text = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
    text.split('\n').forEach((line, i) => {
      const code = line.replace(/(^|\s)\/\/.*$/, '').replace(/\$?\{[^{}]*\}/g, '')
      // The word with a capital, or next to another word: text, not a key such as 'club' or club_settings.
      const says = /(?<![<{/'-])\b(Club|Clubs)\b(?![\w(<.=-])|\b(the|a|an|your|our|this|these|my|for) clubs?\b(?! =|=)|\bclub (admin|news|kit|shop|approval|events|members?|name|colours|setup)\b/
      // JSX text wrapped onto its own line, and people who sign up ("your player profile").
      const wrapped = /^\s*clubs?\b[ .;]/.test(code) || /\b(your|a|my|own) player (profile|record)\b/i.test(code)
      if (wrapped) { found.push(`${f}:${i + 1} ${line.trim().slice(0, 120)}`); return }
      if (!says.test(code) || FALLBACK_NAME.test(code) || ALLOWED[f]?.test(code)) return
      if (/^\s*(import|type|export type|interface|export interface)\b/.test(code)) return
      found.push(`${f}:${i + 1} ${line.trim().slice(0, 120)}`)
    })
  }
  expect(found.join("\n")).toBe("")
})
