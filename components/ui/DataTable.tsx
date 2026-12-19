'use client'
import Menu, { type MenuAction } from './Menu'
import { ListGroup, ListRow } from './ListRow'
import { PHONE_QUERY, useMediaQuery } from './useMediaQuery'
import s from './ui.module.css'

export type Column<T> = {
  key: string
  header: string
  cell: (row: T) => React.ReactNode
}

/**
 * A table on wide screens, list rows on a phone (redesign §3.5). On a phone the row's `title` is line 1, its
 * `detail` line 2, and the actions go into a "⋯" menu; nothing is clipped at 320px.
 */
export default function DataTable<T>({ label, columns, rows, rowKey, title, detail, actions, href }: {
  /** Accessible name of the table / list. */
  label: string
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  title: (row: T) => string
  detail?: (row: T) => React.ReactNode
  actions?: (row: T) => MenuAction[]
  href?: (row: T) => string
}) {
  const phone = useMediaQuery(PHONE_QUERY)
  if (phone) {
    return (
      <ListGroup label={label}>
        {rows.map((r) => (
          <ListRow key={rowKey(r)} title={title(r)} detail={detail?.(r)} href={href?.(r)}
            actions={actions?.(r)} actionsLabel={`Actions for ${title(r)}`} />
        ))}
      </ListGroup>
    )
  }
  return (
    <div className={s.tableWrap}>
      <table className={s.table} aria-label={label}>
        <thead>
          <tr>
            {columns.map((c) => <th key={c.key} scope="col">{c.header}</th>)}
            {actions && <th scope="col"><span className={s.srOnly}>Actions</span></th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)}>
              {columns.map((c) => <td key={c.key}>{c.cell(r)}</td>)}
              {actions && <td className={s.actionsCell}><Menu label={`Actions for ${title(r)}`} actions={actions(r)} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
