import Icon, { type IconName } from './Icon'
import s from './ui.module.css'

/** Redesign §3.9: an icon, one sentence, at most one action. Never a giant empty panel. */
export default function EmptyState({ icon = 'info', children, action }: { icon?: IconName; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className={s.empty}>
      <Icon name={icon} size={28} />
      <p>{children}</p>
      {action}
    </div>
  )
}
