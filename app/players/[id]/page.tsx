import { notFound } from 'next/navigation'
import { getSquadPlayer } from '@/lib/db/people'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { createServerDb } from '@/lib/supabase/server'
import BasicProfile from './_components/BasicProfile'
import StatsProfile from './_components/StatsProfile'

export const dynamic = 'force-dynamic'

/**
 * The one page per player (redesign §4.2: `/stats/[id]` merged in). With scoring, the statistics profile; without,
 * who they are. A player the visitor may not see (hidden junior, archived) is not found.
 */
export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const enabled = await getEnabledModules()
  if (!moduleOn(enabled, 'scoring')) return <BasicProfile playerId={id} />
  const player = await getSquadPlayer(await createServerDb(), id).catch(() => null)
  if (!player) notFound()
  return <StatsProfile />
}
