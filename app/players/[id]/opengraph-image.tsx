import { ImageResponse } from 'next/og'
import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings } from '@/lib/db/club'
import { getSquadPlayer } from '@/lib/db/people'
import { careerBattingTotals, careerBowlingTotals } from '@/lib/db/stats'

export const runtime = 'nodejs'
export const revalidate = 300

export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default async function OGImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const db = await createServerDb()

  const [settingsRes, squadRes, batRes, bowlRes] = await Promise.allSettled([
    getClubSettings(db),
    getSquadPlayer(db, id),
    careerBattingTotals(db, { playerId: id }),
    careerBowlingTotals(db, { playerId: id }),
  ])
  const clubName = settingsRes.status === 'fulfilled' ? settingsRes.value.name : 'Cricket Club'
  // public_players only: junior display rules and archived players are applied by the view.
  const player = squadRes.status === 'fulfilled' ? squadRes.value : null
  if (!player) return new ImageResponse(<div>Not found</div>, size)

  const name = player.display_name ?? 'Player'
  const initials = name.split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase()
  const bat = batRes.status === 'fulfilled' ? batRes.value[0] : undefined
  const bowl = bowlRes.status === 'fulfilled' ? bowlRes.value[0] : undefined

  return new ImageResponse(
    <div
      style={{
        width: '100%', height: '100%',
        background: 'linear-gradient(135deg, #050c1a 0%, #0a1628 60%, #061020 100%)',
        display: 'flex', flexDirection: 'column',
        padding: '60px 72px', fontFamily: 'sans-serif',
      }}
    >
      {/* Club name */}
      <div style={{ display: 'flex', fontSize: 16, fontWeight: 700, color: '#38bdf8', letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 48 }}>
        {clubName}
      </div>

      {/* Player hero */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 40, marginBottom: 48 }}>
        <div style={{
          width: 120, height: 120, borderRadius: 24,
          background: 'linear-gradient(135deg, #1d4ed8, #0ea5e9)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 44, fontWeight: 900, color: '#fff',
          boxShadow: '0 0 0 2px rgba(59,130,246,0.4)',
        }}>{initials}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', fontSize: 60, fontWeight: 900, color: '#f0f8ff', letterSpacing: '-0.03em', lineHeight: 1 }}>{name}</div>
          {(player.batting_style || player.bowling_style) ? (
            <div style={{ display: 'flex', fontSize: 18, color: 'rgba(147,197,253,0.6)' }}>
              {[player.batting_style, player.bowling_style].filter(Boolean).join(' · ')}
            </div>
          ) : null}
        </div>
      </div>

      {/* Stats row */}
      <div style={{ display: 'flex', gap: 20 }}>
        {bat && Number(bat.total_runs) > 0 ? (
          <div style={{ display: 'flex', gap: 20 }}>
            <div style={{ background: 'rgba(37,99,235,0.12)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: 10, padding: '14px 20px', minWidth: 100, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 11, color: 'rgba(147,197,253,0.45)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>Runs</div>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#60a5fa' }}>{String(bat.total_runs)}</div>
            </div>
            <div style={{ background: 'rgba(37,99,235,0.12)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: 10, padding: '14px 20px', minWidth: 80, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 11, color: 'rgba(147,197,253,0.45)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>Avg</div>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#60a5fa' }}>{bat.average != null ? Number(bat.average).toFixed(1) : '—'}</div>
            </div>
            <div style={{ background: 'rgba(37,99,235,0.12)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: 10, padding: '14px 20px', minWidth: 80, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 11, color: 'rgba(147,197,253,0.45)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>Best</div>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#60a5fa' }}>{bat.highest_score != null ? String(bat.highest_score) : '—'}</div>
            </div>
          </div>
        ) : null}
        {bowl && Number(bowl.wickets) > 0 ? (
          <div style={{ display: 'flex', gap: 20 }}>
            <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 10, padding: '14px 20px', minWidth: 100, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 11, color: 'rgba(252,165,165,0.5)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>Wickets</div>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#fca5a5' }}>{String(bowl.wickets)}</div>
            </div>
            <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 10, padding: '14px 20px', minWidth: 80, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 11, color: 'rgba(252,165,165,0.5)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>Econ</div>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#fca5a5' }}>{bowl.economy != null ? Number(bowl.economy).toFixed(2) : '—'}</div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Glow */}
      <div style={{
        position: 'absolute', top: -60, right: -60,
        width: 360, height: 360, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(37,99,235,0.12) 0%, transparent 70%)',
      }} />
    </div>,
    { ...size }
  )
}
