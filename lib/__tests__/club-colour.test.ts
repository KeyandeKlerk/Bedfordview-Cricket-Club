import { describe, expect, it } from 'vitest'
import { accentCss, channels, readableOnDark, solidForWhiteText } from '../club-colour'

const rgb = (hex: string) => hex.slice(1).match(/../g)!.map((h) => parseInt(h, 16))
const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

describe('club accent (redesign B10)', () => {
  it('a solid button carries white text at 4.5:1, a dark colour is kept as it is', () => {
    expect(solidForWhiteText('#0b5d3b')).toBe('#0b5d3b')
    for (const c of ['#f5c518', '#38bdf8', '#2563eb', '#ffffff']) expect(contrast(rgb(solidForWhiteText(c)), [255, 255, 255]), c).toBeGreaterThanOrEqual(4.5)
  })
  it('as text on the dark surface it reads at 4.5:1', () => {
    for (const c of ['#0b5d3b', '#2563eb', '#000000', '#7f1d1d']) expect(contrast(rgb(readableOnDark(c)), [10, 22, 40]), c).toBeGreaterThanOrEqual(4.5)
    expect(readableOnDark('#f5c518')).toBe('#f5c518')
  })
  it('replaces the fixed sky blue in every theme, keeping .always-dark dark', () => {
    const css = accentCss('#0b5d3b')
    expect(channels('#0b5d3b')).toBe('11 93 59')
    expect(css).toContain('html:root[data-theme="light"]')
    expect(css).toContain('prefers-color-scheme: light')
    expect(css.match(/--c-sky:/g)).toHaveLength(5)
    expect(css).not.toMatch(/56 189 248/)
  })
})
