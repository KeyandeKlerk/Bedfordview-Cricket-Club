import Link from 'next/link'
import Icon from './Icon'
import Menu, { type MenuAction } from './Menu'
import s from './ui.module.css'

/** Initials in a circle, for a person's row. */
export function Avatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
  return <span className={s.avatar} aria-hidden="true">{initials}</span>
}

/** A list in one card, optionally under a section heading (redesign §3.5). */
export function ListGroup({ heading, children, label }: { heading?: string; label?: string; children: React.ReactNode }) {
  return (
    <section aria-label={heading ? undefined : label}>
      {heading && <h2 className={s.groupHeading}>{heading}</h2>}
      <ul className={s.group}>{children}</ul>
    </section>
  )
}

/**
 * One row: a title (16px), one detail line, an optional leading avatar or icon, a badge only when something is
 * notable, an optional value, and either a chevron (when it links) or a "⋯" menu of actions.
 */
export function ListRow({ title, detail, leading, badge, value, href, onClick, actions, actionsLabel }: {
  title: React.ReactNode
  detail?: React.ReactNode
  leading?: React.ReactNode
  badge?: React.ReactNode
  value?: React.ReactNode
  href?: string
  onClick?: () => void
  actions?: MenuAction[]
  /** Accessible name of the "⋯" button, e.g. "Actions for Main Oval". */
  actionsLabel?: string
}) {
  const main = (
    <>
      {leading && <span className={s.leading}>{leading}</span>}
      <span className={s.rowMain}>
        <span className={s.rowTitle}>{title}</span>
        {detail && <span className={s.rowDetail}>{detail}</span>}
      </span>
      {badge}
      {value !== undefined && <span className={s.rowValue}>{value}</span>}
      {href && <Icon name="chevron-right" size={20} className={s.chevron} />}
    </>
  )
  return (
    <li>
      <div className={s.row}>
        {href ? <Link href={href} className={s.rowLink}>{main}</Link>
          : onClick ? <button type="button" className={s.rowLink} onClick={onClick}>{main}</button>
          : <span className={`${s.rowLink} ${s.rowStatic}`}>{main}</span>}
        {actions && actions.length > 0 && <Menu label={actionsLabel ?? 'Actions'} actions={actions} />}
      </div>
    </li>
  )
}
