import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import ModuleGate from '@/components/ModuleGate'
import { getMatch } from '@/lib/db/cricket'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { matchMetadata } from '@/lib/share/metadata'
import { createServerDb } from '@/lib/supabase/server'

type Params = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return moduleOn(await getEnabledModules(), 'matches') ? matchMetadata((await params).id, 'matches') : {}
}

export default async function MatchLayout({ children, params }: Params & { children: React.ReactNode }) {
  const enabled = await getEnabledModules()
  if (moduleOn(enabled, 'matches') && !moduleOn(enabled, 'scoring')) {
    // This page is the ball-by-ball scorecard: without scoring a finished match has only its result.
    const { id } = await params
    const match = await getMatch(await createServerDb(), id).catch(() => null)
    if (match?.status === 'completed' || match?.status === 'abandoned') redirect(`/results/${id}`)
  }
  return <ModuleGate module="matches">{children}</ModuleGate>
}
