import s from './ui.module.css'

export type BadgeTone = 'good' | 'bad' | 'warn' | 'info' | 'neutral' | 'live'

/** Redesign §3.2: the word carries the meaning, the colour only supports it. `live` shows a dot and "Live". */
export default function Badge({ tone = 'neutral', children, className }: { tone?: BadgeTone; children?: React.ReactNode; className?: string }) {
  return (
    <span className={[s.badge, s[tone], className ?? ''].filter(Boolean).join(' ')}>
      {tone === 'live' && <span className={s.liveDot} aria-hidden="true" />}
      {children ?? (tone === 'live' ? 'Live' : null)}
    </span>
  )
}
