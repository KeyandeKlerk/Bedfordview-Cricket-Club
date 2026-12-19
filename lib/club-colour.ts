/** Convert #rrggbb hex to "r,g,b" for use in rgba() */
export function hexToRgb(hex: string): string {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  if (isNaN(r) || isNaN(g) || isNaN(b)) return '37,99,235'
  return `${r},${g},${b}`
}

function luminance([r, g, b]: number[]): number {
  const [x, y, z] = [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * x + 0.7152 * y + 0.0722 * z
}

/** The club's colour, darkened only as far as needed to read as text on the light background (4.5:1). */
export function readableOnLight(hex: string): string {
  let rgb = hexToRgb(hex).split(',').map(Number)
  const light = luminance([244, 247, 252])
  while ((light + 0.05) / (luminance(rgb) + 0.05) < 4.5) rgb = rgb.map((v) => Math.floor(v * 0.94))
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

const parse = (hex: string) => hexToRgb(hex).split(',').map(Number)
const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
const contrast = (a: number[], b: number[]) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

/** The club's colour for a solid button with white text: darkened only as far as needed for 4.5:1. */
export function solidForWhiteText(hex: string): string {
  let rgb = parse(hex)
  while (contrast(rgb, [255, 255, 255]) < 4.5) rgb = rgb.map((v) => Math.floor(v * 0.94))
  return toHex(rgb)
}

/** The club's colour as text on the dark surface (#0a1628): lightened toward white only as far as needed for 4.5:1. */
export function readableOnDark(hex: string): string {
  let rgb = parse(hex)
  for (let i = 0; i < 40 && contrast(rgb, [10, 22, 40]) < 4.5; i++) rgb = rgb.map((v) => v + (255 - v) * 0.08)
  return toHex(rgb)
}

/** "r g b" for a channel triple CSS variable (globals.css THEMES). */
export function channels(hex: string): string {
  return parse(hex).join(' ')
}

/**
 * The club's accent for every theme, as CSS (redesign B10: one accent; the fixed sky blue follows the club colour).
 * The selectors carry `html` so they outrank the THEMES blocks in globals.css whatever order the sheets load in.
 */
export function accentCss(primary: string): string {
  const solid = channels(solidForWhiteText(primary))
  const onDark = channels(readableOnDark(primary))
  const onLight = channels(readableOnLight(primary))
  const dark = `--c-accent: ${solid}; --c-accent-text: ${onDark}; --c-sky: ${onDark}; --c-sky-soft: ${onDark};`
  const light = `--c-accent: ${solid}; --c-accent-text: ${onLight}; --c-sky: ${onLight}; --c-sky-soft: ${onLight};`
  return `html:root, html .always-dark { ${dark} }
html:root[data-theme="light"] { ${light} }
html:root[data-theme="light"] .always-dark { ${dark} }
@media (prefers-color-scheme: light) {
  html:root:not([data-theme="dark"]):not([data-theme="light"]) { ${light} }
  html:root:not([data-theme="dark"]):not([data-theme="light"]) .always-dark { ${dark} }
}`
}
