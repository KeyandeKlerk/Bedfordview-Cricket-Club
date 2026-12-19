import s from './ui.module.css'

/** Redesign §3.10: a surface with a border, radius 12. */
export default function Card({ children, className, as: Tag = 'div' }: { children: React.ReactNode; className?: string; as?: 'div' | 'section' | 'article' }) {
  return <Tag className={[s.card, className ?? ''].filter(Boolean).join(' ')}>{children}</Tag>
}
