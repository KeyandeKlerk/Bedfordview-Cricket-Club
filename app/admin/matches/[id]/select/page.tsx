'use client'
import Link from 'next/link'
import { useSelectXI } from './_lib/useSelectXI'
import { SelectStyles } from './_components/SelectStyles'
import { SelectHero } from './_components/SelectHero'
import { ReorderSection } from './_components/ReorderSection'
import { PlayerList } from './_components/PlayerList'
import { StickyFooter } from './_components/StickyFooter'
import { OverrideModal } from './_components/OverrideModal'
import SafeguardingWarning from '@/components/safeguarding/SafeguardingWarning'
import { picksJuniors } from '@/lib/selection'
import AnnouncedXi from '@/components/share/AnnouncedXi'

export default function SelectXIPage() {
  const s = useSelectXI()
  const { error, loading, selectedCount, xiSize, overrideTarget, toastMsg, match, players, otherTeam } = s

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 100 }}>
      <SelectStyles />

      {/* ── HERO ── */}
      <SelectHero s={s} />

      <div className="container" style={{ paddingTop: 20 }}>
        {error && (
          <div className="sx-error">
            <span>⚠</span>
            <span>{error}</span>
          </div>
        )}

        {otherTeam && <p role="note" data-testid="other-team" style={{ color: 'var(--muted)', fontSize: 14 }}>You don’t coach {match?.team.name}, so you cannot pick this side. Once it is announced, it is on the <Link href={`/matches/${match?.id}`}>match page</Link>.</p>}

        {match && picksJuniors(match.team.category, players) && <SafeguardingWarning context={match.team.category === 'junior' ? 'picking junior teams' : 'picking junior players'} />}

        {/* ── REORDER SECTION (visible once the XI is full) ── */}
        {!loading && selectedCount === xiSize && <ReorderSection s={s} />}

        {/* ── SHARE THE ANNOUNCED TEAM (public names only) ── */}
        {match && <AnnouncedXi match={match} showList={false} refreshKey={players.filter(p => p.announced).length} />}

        {/* ── PLAYER LIST ── */}
        {!otherTeam && <PlayerList s={s} />}
      </div>

      {/* ── STICKY FOOTER ── */}
      {!otherTeam && <StickyFooter s={s} />}

      {/* ── OVERRIDE MODAL ── */}
      {overrideTarget && <OverrideModal s={s} />}

      {/* ── TOAST ── */}
      {toastMsg && <div className="sx-toast">{toastMsg}</div>}
    </div>
  )
}
