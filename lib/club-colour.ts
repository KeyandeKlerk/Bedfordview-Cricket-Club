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
