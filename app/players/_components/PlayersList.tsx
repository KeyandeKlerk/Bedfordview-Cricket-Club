'use client'
import { useMemo, useState } from 'react'
import type { SquadPlayer } from '@/lib/db/people'
import { Avatar, ListGroup, ListRow } from '@/components/ui/ListRow'
import { Input } from '@/components/ui/Field'
import EmptyState from '@/components/ui/EmptyState'

/** Styles in plain words: "Right-hand bat · Left-arm spin". */
export function styleLine(p: Pick<SquadPlayer, 'batting_style' | 'bowling_style' | 'jersey_number'>): string {
  return [p.jersey_number != null ? `#${p.jersey_number}` : null, p.batting_style, p.bowling_style].filter(Boolean).join(' · ')
}

/** Everyone who plays, A to Z, with a name search (redesign §5.4). Squads are never listed to visitors. */
export default function PlayersList({ players }: { players: SquadPlayer[] }) {
  const [q, setQ] = useState('')
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return needle ? players.filter((p) => (p.display_name ?? '').toLowerCase().includes(needle)) : players
  }, [players, q])
  if (players.length === 0) return <EmptyState icon="users">No players to show yet.</EmptyState>
  return (
    <>
      <div style={{ maxWidth: 360, marginBottom: 20 }}>
        <Input label="Find a player" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name" autoComplete="off" />
      </div>
      {shown.length === 0 ? <EmptyState icon="search">No player called “{q.trim()}”.</EmptyState> : (
        <ListGroup label="Players">
          {shown.map((p) => {
            const name = p.display_name ?? 'Player'
            return <ListRow key={p.id} href={`/players/${p.id}`} leading={<Avatar name={name} />} title={name} detail={styleLine(p) || undefined} />
          })}
        </ListGroup>
      )}
      <p style={{ marginTop: 12, fontSize: 14, color: 'var(--muted)' }}>{shown.length} {shown.length === 1 ? 'player' : 'players'}</p>
    </>
  )
}
