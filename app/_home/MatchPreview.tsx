import Link from 'next/link'

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('en-ZA', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
  })
}

export type Row = { id: string; home_team: string; away_team: string; date: string; venue: string | null; overs: number | null; result: string | null }

/** The next fixtures and the latest results. */
export default function MatchPreview({ upcoming, recent }: { upcoming: Row[]; recent: Row[] }) {
  return (
      <section className="preview-section">
        <div className="container">
          <div className="preview-grid">
            {/* UPCOMING */}
            <div>
              <div className="preview-col-header">
                <div className="preview-col-title">Upcoming</div>
                <Link href="/fixtures" className="preview-col-link">All Fixtures →</Link>
              </div>
              <div className="preview-card-list">
                {upcoming.length === 0 ? (
                  <div className="empty-state">No upcoming fixtures scheduled.</div>
                ) : upcoming.map(m => (
                  <div key={m.id} className="match-row">
                    <div className="match-row-accent" />
                    <div className="match-row-body">
                      <div>
                        <div className="match-vs">{m.home_team} vs {m.away_team}</div>
                        <div className="match-meta">{formatDate(m.date)}{m.venue ? ` · ${m.venue}` : ''}</div>
                      </div>
                      <span className="match-badge">{m.overs === 20 ? 'T20' : `${m.overs ?? '?'}ov`}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* RECENT RESULTS */}
            <div>
              <div className="preview-col-header">
                <div className="preview-col-title">Results</div>
                <Link href="/results" className="preview-col-link">All Results →</Link>
              </div>
              <div className="preview-card-list">
                {recent.length === 0 ? (
                  <div className="empty-state">No results recorded yet.</div>
                ) : recent.map(m => (
                  <Link href={`/results/${m.id}`} key={m.id} className="match-row">
                    <div className="match-row-accent" style={{ background: 'linear-gradient(180deg, #0ea5e9, rgb(var(--c-indigo)))' }} />
                    <div className="match-row-body">
                      <div>
                        <div className="match-vs">{m.home_team} vs {m.away_team}</div>
                        <div className="match-meta">{formatDate(m.date)} · {m.overs} overs</div>
                      </div>
                      {m.result && <div className="match-result">{m.result}</div>}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
  )
}
