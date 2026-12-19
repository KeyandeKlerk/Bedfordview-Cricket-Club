import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getMatch } from '@/lib/db/cricket'
import { getClubSettings } from '@/lib/db/club'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { matchMetadata } from '@/lib/share/metadata'
import { createServerDb } from '@/lib/supabase/server'
import LiveMatchView from './_components/LiveMatchView'
import ResultView, { type ResultTab } from './_components/ResultView'
import MatchAnalysis from './_components/MatchAnalysis'
import MatchPreview from './_components/MatchPreview'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return moduleOn(await getEnabledModules(), 'matches') ? matchMetadata((await params).id) : {}
}

/**
 * The one page per match (redesign §5.3). A finished match shows Summary · Scorecard · Analysis (with analytics);
 * an upcoming one shows Preview; a live one the real-time view (live score and scorecard).
 */
export default async function MatchPage({ params, searchParams }: Props) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams])
  const db = await createServerDb()
  const match = await getMatch(db, id).catch(() => null)
  if (!match) notFound()
  if (match.status === 'upcoming' || match.status === 'cancelled') {
    const settings = await getClubSettings(db).catch(() => null)
    return <MatchPreview match={match} clubShortName={settings?.short_name ?? 'CC'} timezone={settings?.timezone ?? undefined} />
  }
  if (match.status !== 'completed' && match.status !== 'abandoned') return <LiveMatchView />

  const enabled = await getEnabledModules()
  const analysisOn = moduleOn(enabled, 'analytics')
  const chosen: ResultTab = tab === 'scorecard' || (tab === 'analysis' && analysisOn) ? tab : 'summary'
  return (
    <ResultView id={id} tab={chosen} analysisOn={analysisOn}
      analysis={chosen === 'analysis' ? <MatchAnalysis matchId={id} /> : null} />
  )
}
