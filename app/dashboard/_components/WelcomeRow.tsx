import type { DashboardData } from '../_lib/loadDashboard'

export function WelcomeRow({ d }: { d: DashboardData }) {
  const { firstName, initials, roleLabel, tod, todayStr } = d
  return (
      <section className="db-welcome container">
        <div className="db-welcome-left">
          <div className="db-initials">{initials}</div>
          <div>
            <h1 className="db-greeting">Good {tod}, {firstName}</h1>
            <p className="db-date">{todayStr}</p>
          </div>
        </div>
        <span className="db-role-badge">
          <span className="db-role-dot" />
          {roleLabel}
        </span>
      </section>
  )
}
