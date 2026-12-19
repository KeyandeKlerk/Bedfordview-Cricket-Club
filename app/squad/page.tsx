import Link from 'next/link'
import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings } from '@/lib/db/club'
import { listSquad, type SquadPlayer } from '@/lib/db/people'
import { getWords } from '@/lib/wording-server'

async function loadAll(): Promise<SquadPlayer[]> {
  const db = await createServerDb()
  const out: SquadPlayer[] = []
  for (let page = 0; page < 20; page++) {
    const rows = await listSquad(db, { page })
    out.push(...rows)
    if (rows.length < 100) break
  }
  return out
}

export default async function SquadPage() {
  const w = await getWords()
  const db = await createServerDb()
  const [players, settings] = await Promise.all([loadAll().catch(() => []), getClubSettings(db).catch(() => null)])
  const clubName = settings?.name ?? `the ${w.org}`

  return (
    <>
      <style>{`
        .squad-page { padding-top: var(--nav-h); min-height: 100vh; padding-bottom: 80px; }
        .squad-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; padding-top: 32px; }
        .squad-card {
          display: flex; align-items: center; gap: 14px; padding: 16px 18px; text-decoration: none;
          background: rgb(var(--c-card) / 0.7); border: 1px solid rgb(var(--c-blue-mid) / 0.14); border-radius: 12px;
          transition: border-color 0.2s, transform 0.2s;
        }
        .squad-card:hover { border-color: rgb(var(--c-blue-mid) / 0.35); transform: translateY(-2px); }
        .squad-avatar {
          flex-shrink: 0; width: 48px; height: 48px; border-radius: 50%;
          background: linear-gradient(135deg, #1d4ed8 0%, #0ea5e9 100%);
          display: flex; align-items: center; justify-content: center;
          font-family: 'Syne', sans-serif; font-weight: 800; font-size: 16px; color: #fff;
        }
        .squad-name { font-family: 'Syne', sans-serif; font-size: 15px; font-weight: 700; color: rgb(var(--c-ink)); }
        .squad-meta { font-family: 'Outfit', sans-serif; font-size: 11px; color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k))); margin-top: 3px; }
        .squad-empty { text-align: center; padding: 80px 0; color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k))); font-family: 'Outfit', sans-serif; font-size: 15px; }
      `}</style>
      <div className="squad-page">
        <div className="page-hero">
          <div className="container">
            <div className="section-label">The Team</div>
            <h1>Squad</h1>
            <p style={{ marginTop: 12, fontSize: 15 }}>Players at {clubName}.</p>
          </div>
        </div>
        <div className="container">
          {players.length === 0 ? (
            <div className="squad-empty">No players to show yet.</div>
          ) : (
            <div className="squad-grid">
              {players.map(p => {
                const name = p.display_name ?? 'Player'
                const initials = name.split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase()
                const meta = [p.jersey_number != null ? `#${p.jersey_number}` : null, p.playing_role].filter(Boolean).join(' · ')
                return (
                  <Link key={p.id} href={`/players/${p.id}`} className="squad-card">
                    <div className="squad-avatar">{initials}</div>
                    <div>
                      <div className="squad-name">{name}</div>
                      {meta && <div className="squad-meta">{meta}</div>}
                    </div>
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
