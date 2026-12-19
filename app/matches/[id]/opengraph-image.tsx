import { matchLabel } from '@/lib/cricket/match-label'
import { ImageResponse } from 'next/og'
import { createServerDb } from '@/lib/supabase/server'
import { getInningsStates, getMatch } from '@/lib/db/cricket'
import { getClubSettings } from '@/lib/db/club'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { deriveResultText } from '@/lib/cricket/engine'

export const runtime = 'nodejs'
export const revalidate = 60

export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

function overs(balls: number) {
  return `${Math.floor(balls / 6)}.${balls % 6}`
}

export default async function OGImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // Images do not pass through the page's module gate.
  if (!moduleOn(await getEnabledModules(), 'matches')) return new Response(null, { status: 404 })
  const db = await createServerDb()

  const [matchRes, statesRes, settingsRes] = await Promise.allSettled([
    getMatch(db, id), getInningsStates(db, id), getClubSettings(db),
  ])
  const match = matchRes.status === 'fulfilled' ? matchRes.value : null
  const states = statesRes.status === 'fulfilled' ? statesRes.value : []
  const clubName = settingsRes.status === 'fulfilled' ? settingsRes.value.name : 'Cricket Club'
  const clubShort = settingsRes.status === 'fulfilled' ? settingsRes.value.short_name : 'CC'

  const opponent = match?.opponent?.canonical_name ?? 'Opposition'
  const competition = match ? matchLabel(match) : ''
  const date = match?.match_date ? new Date(match.match_date).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : ''

  // Scores entered by hand have no innings order: ours, then theirs.
  const byHand = states.length === 0
  let score1 = byHand ? match?.our_score ?? '' : '', score2 = byHand ? match?.their_score ?? '' : '', resultText = match?.result_text ?? ''

  for (const st of states) {
    const scoreStr = `${st.total_runs ?? 0}/${st.wickets ?? 0} (${overs(st.legal_balls ?? 0)})`
    if (st.innings_number === 1) score1 = scoreStr
    else if (st.innings_number === 2) score2 = scoreStr
  }

  if (!resultText && states.length === 2) {
    const [s1, s2] = states
    resultText = deriveResultText(s1.total_runs ?? 0, s2.total_runs ?? 0, s2.wickets ?? 0, s2.batting_side === match?.our_team_side, clubShort)
  }

  return new ImageResponse(
    <div
      style={{
        width: '100%', height: '100%',
        background: 'linear-gradient(135deg, #050c1a 0%, #0a1628 60%, #061020 100%)',
        display: 'flex', flexDirection: 'column',
        padding: '60px 72px', fontFamily: 'sans-serif',
        position: 'relative',
      }}
    >
      {/* Top bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 48 }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: '#38bdf8', letterSpacing: '0.15em', textTransform: 'uppercase' }}>
          {clubName}
        </div>
        {competition && (
          <div style={{ fontSize: 14, color: 'rgba(147,197,253,0.5)', letterSpacing: '0.1em' }}>{competition}</div>
        )}
      </div>

      {/* Main matchup */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginBottom: 32 }}>
        <div style={{ fontSize: 64, fontWeight: 900, color: '#f0f8ff', letterSpacing: '-0.03em', lineHeight: 1 }}>{clubShort}</div>
        <div style={{ fontSize: 28, fontWeight: 700, color: '#38bdf8', padding: '6px 18px', borderRadius: 8, background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.25)' }}>vs</div>
        <div style={{ fontSize: 64, fontWeight: 900, color: '#f0f8ff', letterSpacing: '-0.03em', lineHeight: 1 }}>{opponent}</div>
      </div>

      {/* Scores */}
      {(score1 || score2) && (
        <div style={{ display: 'flex', gap: 24, marginBottom: 36 }}>
          {score1 && (
            <div style={{ background: 'rgba(37,99,235,0.12)', border: '1px solid rgba(59,130,246,0.25)', borderRadius: 10, padding: '14px 24px', display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 12, color: 'rgba(147,197,253,0.5)', marginBottom: 4, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{byHand ? clubShort : '1st Innings'}</div>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#60a5fa', letterSpacing: '-0.02em' }}>{score1}</div>
            </div>
          )}
          {score2 && (
            <div style={{ background: 'rgba(37,99,235,0.12)', border: '1px solid rgba(59,130,246,0.25)', borderRadius: 10, padding: '14px 24px', display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 12, color: 'rgba(147,197,253,0.5)', marginBottom: 4, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{byHand ? opponent : '2nd Innings'}</div>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#60a5fa', letterSpacing: '-0.02em' }}>{score2}</div>
            </div>
          )}
        </div>
      )}

      {/* Result */}
      {resultText && (
        <div style={{ fontSize: 28, fontWeight: 700, color: '#38bdf8', marginBottom: 24 }}>{resultText}</div>
      )}

      {/* Date */}
      <div style={{ marginTop: 'auto', fontSize: 16, color: 'rgba(147,197,253,0.4)' }}>{date}</div>

      {/* Decorative glow */}
      <div style={{
        position: 'absolute', top: -80, right: -80,
        width: 400, height: 400, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(37,99,235,0.15) 0%, transparent 70%)',
      }} />
    </div>,
    { ...size }
  )
}
