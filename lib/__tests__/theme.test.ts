import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { readableOnLight } from '../club-colour'
import { parseTheme } from '../theme'

const css = readFileSync('app/globals.css', 'utf8')
const block = (from: string) => { const i = css.indexOf('{', css.indexOf(from)); return css.slice(i + 1, css.indexOf('}', i)) }
const vars = (b: string) => Object.fromEntries([...b.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]))
const dark = vars(block(':root, .always-dark')), light = vars(block(':root[data-theme="light"]'))
const device = vars(block(':root:not([data-theme="dark"])'))

const rgb = (v: string) => v.split(' ').map(Number)
const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

it('light is the same whether chosen or taken from the device, and misses no colour', () => {
  expect(device).toEqual(light)
  expect(Object.keys(light).sort()).toEqual(Object.keys(dark).sort())
})

it('text colours can be read on the light background and on white', () => {
  for (const n of ['ink', 'ink-strong', 'ink-soft', 'blue-mid', 'blue-bright', 'sky', 'sky-soft', 'red', 'red-soft', 'red-bright', 'green', 'green-soft', 'green-bright', 'amber', 'gold', 'orange', 'slate', 'emerald', 'accent-text', 'amber-soft']) {
    for (const on of ['bg', 'surface']) expect(contrast(rgb(light[`--c-${n}`]), rgb(light[`--c-${on}`])), `${n} on ${on}`).toBeGreaterThanOrEqual(4.4)
  }
})

it('every colour used exists', () => {
  const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : /\.(tsx?|css)$/.test(e.name) ? [`${d}/${e.name}`] : []))
  const used = new Set(['app', 'components'].flatMap(files).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/var\((--c-[\w-]+)/g)].map((m) => m[1])))
  expect([...used].filter((v) => !(v in dark))).toEqual([])
})

it('a pale club colour is darkened for text on light, a dark one is kept', () => {
  expect(readableOnLight('#1d4ed8')).toBe('#1d4ed8')
  const c = readableOnLight('#facc15').slice(1).match(/../g)!.map((h) => parseInt(h, 16))
  expect(contrast(c, [244, 247, 252])).toBeGreaterThanOrEqual(4.5)
})

it('only light and dark are themes', () => {
  expect(['light', 'dark', 'x', '', undefined].map(parseTheme)).toEqual(['light', 'dark', null, null, null])
})
