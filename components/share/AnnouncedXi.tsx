'use client'
import { useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { getAnnouncedXi, type AnnouncedXiEntry } from '@/lib/db/availability'
import { useClub, useModules } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { selectionShareText } from '@/lib/share/text'
import ShareLinks from './ShareLinks'
import ShareStyles from './ShareStyles'
import { useOrigin } from './useOrigin'

interface Props {
  match: { id: string; match_date: string; opponent: { canonical_name: string } | null; ground: { name: string } | null }
  /** Change to refetch (e.g. after the coach announces). */
  refreshKey?: unknown
  /** Show the names on the page too (the public view); the coach page only needs the share buttons. */
  showList?: boolean
}

/** The announced XI (public names only) with a share control. Renders nothing until a selection is announced. */
export default function AnnouncedXi({ match, refreshKey, showList = true }: Props) {
  const club = useClub()
  const origin = useOrigin()
  const [entries, setEntries] = useState<AnnouncedXiEntry[]>([])

  const teamsOn = moduleOn(useModules(), 'team_management')
  useEffect(() => {
    if (!teamsOn) return
    let cancelled = false
    getAnnouncedXi(createBrowserDb(), match.id)
      .then((r) => { if (!cancelled) setEntries(r) })
      .catch(() => { if (!cancelled) setEntries([]) })
    return () => { cancelled = true }
  }, [match.id, refreshKey, teamsOn])

  if (!teamsOn || entries.length === 0) return null
  const xi = entries.filter((e) => e.role === 'player')
  const text = selectionShareText(
    { id: match.id, match_date: match.match_date, opponent: match.opponent?.canonical_name ?? 'TBC', ground: match.ground?.name },
    entries, { clubShortName: club.shortName, siteOrigin: origin, timezone: club.timezone },
  )
  const names = (list: AnnouncedXiEntry[]) => list.filter((e) => e.name)
  const hidden = xi.length - names(xi).length
  const others = (role: string) => names(entries.filter((e) => e.role === role)).map((e) => e.name).join(', ')

  return (
    <section className="shr-xi" aria-label="Announced team" data-testid="announced-xi">
      <ShareStyles />
      <h2>Team announced</h2>
      {showList && (
        <>
          <ol>
            {names(xi).map((e, i) => <li key={e.player_id ?? i}>{e.name}</li>)}
          </ol>
          {hidden > 0 && <p>+ {hidden} more</p>}
          {others('12th_man') && <p>12th man: {others('12th_man')}</p>}
          {others('reserve') && <p>Reserves: {others('reserve')}</p>}
        </>
      )}
      <ShareLinks text={text} title={`${club.shortName} team announced`} label="Share team on WhatsApp" />
    </section>
  )
}
