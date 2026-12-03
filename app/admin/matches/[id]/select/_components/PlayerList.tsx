import { needsMembershipOverride } from '@/lib/selection'
import { styleInfo } from '../_lib/types'
import { PlayerRowSkeleton } from './PlayerRowSkeleton'
import type { SelectState } from '../_lib/useSelectXI'

export function PlayerList({ s }: { s: SelectState }) {
  const { readOnly, roTitle, players, requireMembership, loading, selectedCount, xiSize, togglePlayer, setPickReason } = s
  return (
      <div className="card" style={{ overflow: 'hidden', marginBottom: 0 }}>
        <div className="sx-section-label">
          Squad
          <div className="sx-section-line" />
          <span style={{ color: selectedCount === xiSize ? 'var(--green)' : 'var(--sky)', fontWeight: 800 }}>
            {selectedCount}/{xiSize}
          </span>
        </div>

        {loading ? (
          Array.from({ length: 8 }).map((_, i) => <PlayerRowSkeleton key={i} />)
        ) : players.length === 0 ? (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 14 }}>
            No active players found.
          </div>
        ) : (
          players.map(player => {
            const canAdd = !player.selected && selectedCount < xiSize
            const isClickable = player.selected || canAdd || player.avail_status === 'unavailable'
            const needsReason = player.selected && requireMembership && !player.is_member
            return (
              <div key={player.id}>
              <div
                className={`sx-player-row${player.selected ? ' selected' : ''}${player.avail_status === 'unavailable' ? ' unavailable' : ''}`}
                onClick={() => isClickable && togglePlayer(player)}
                role="button"
                aria-pressed={player.selected}
                tabIndex={0}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); isClickable && togglePlayer(player) } }}
                style={{ cursor: isClickable ? 'pointer' : 'default' }}
              >
                <div className={`sx-pos-badge${player.selected ? ' filled' : ''}`}>
                  {player.selected ? player.position : ''}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="sx-player-name">{player.first_name} {player.last_name}</div>
                  {styleInfo(player) && (
                    <div className="sx-player-style">{styleInfo(player)}</div>
                  )}
                </div>
                {player.withdrawn && (
                  <span className="sx-avail-pill sx-avail-withdrawn">↩ Withdrawn</span>
                )}
                {player.announced && (
                  <span className="sx-avail-pill sx-avail-available">Announced</span>
                )}
                <span className={`sx-avail-pill ${player.is_member ? 'sx-avail-available' : 'sx-avail-no_response'}`}>
                  {player.is_member ? 'Member' : 'No membership'}
                </span>
                <span className={`sx-avail-pill sx-avail-${player.avail_status}`}>
                  {player.avail_status === 'available' && '✓ Available'}
                  {player.avail_status === 'tentative' && '? Tentative'}
                  {player.avail_status === 'unavailable' && '✗ Unavailable'}
                  {player.avail_status === 'no_response' && '— No response'}
                </span>
              </div>
              {needsReason && (
                <div style={{ padding: '0 16px 12px 60px', borderBottom: '1px solid var(--border)' }}>
                  <label htmlFor={`override-${player.id}`} style={{ fontSize: 12, color: 'var(--muted)' }}>
                    Override reason (no active membership)
                  </label>
                  <input
                    id={`override-${player.id}`}
                    className="input"
                    value={player.override_reason ?? ''}
                    onChange={e => setPickReason(player.id, e.target.value)}
                    placeholder="e.g. Membership payment arranged"
                    aria-invalid={needsMembershipOverride(requireMembership, player)}
                    disabled={readOnly}
                    title={roTitle}
                  />
                </div>
              )}
              </div>
            )
          })
        )}
      </div>
  )
}
