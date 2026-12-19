import PageHeader from '@/components/ui/PageHeader'
import type { ProfileState } from '../_lib/usePlayerProfile'

/** Name, styles in plain words, and back to Players (redesign §5.4). */
export function ProfileHero({ p }: { p: ProfileState }) {
  const { player, loading, notFound } = p
  const back = { href: '/players', label: 'Players' }
  if (loading) return <PageHeader title="Loading…" back={back} />
  if (notFound || !player) return <PageHeader title="Player not found" back={back} />
  const styles = [player.batting_style, player.bowling_style].filter(Boolean).join(' · ')
  return (
    <PageHeader back={back}
      title={<>{player.display_name}{player.nickname && <span className="player-nickname"> “{player.nickname}”</span>}</>}
      description={[styles, player.is_active ? null : 'No longer playing'].filter(Boolean).join(' · ') || undefined} />
  )
}
