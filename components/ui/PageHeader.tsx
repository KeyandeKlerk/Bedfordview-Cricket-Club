import Link from 'next/link'
import Icon from './Icon'
import s from './ui.module.css'

/** Redesign §3.3: replaces the big hero on inner pages. One title (the page's only h1), at most one action. */
export default function PageHeader({ title, description, back, action }: {
  title: React.ReactNode
  description?: React.ReactNode
  back?: { href: string; label: string }
  action?: React.ReactNode
}) {
  return (
    <header className={s.header}>
      <div>
        {back && (
          <Link href={back.href} className={s.back}><Icon name="chevron-left" size={18} />{back.label}</Link>
        )}
        <h1 className={s.title}>{title}</h1>
        {description && <p className={s.description}>{description}</p>}
      </div>
      {action && <div>{action}</div>}
    </header>
  )
}
