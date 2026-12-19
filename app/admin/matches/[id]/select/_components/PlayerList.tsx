import { ageLimit } from '@/lib/cricket/match-label'
import { needsMembershipOverride, playsUp } from '@/lib/selection'
import { styleInfo } from '../_lib/types'
import { PlayerRowSkeleton } from './PlayerRowSkeleton'
import type { SelectState } from '../_lib/useSelectXI'

export function PlayerList({ s }: { s: SelectState }) {
  const { ageFilter, setAgeFilter, bands, match, readOnly, roTitle, players, requireMembership, membershipsOn, loading, selectedCount, xiSize, togglePlayer, setPickReason } = s
  const hasSquad = players.some(p => p.in_squad)
  return (
      <div className="card" style={{ overflow: 'hidden', marginBottom: 0 }}>
        <div className="sx-section-label">
          Players
          <div className="sx-section-line" />
          <span style={{ color: selectedCount === xiSize ? 'var(--green)' : 'var(--sky)', fontWeight: 800 }}>
            {selectedCount}/{xiSize}
          </span>
        </div>

        {!loading && bands.length > 0 && (
          <div style={{ padding: '0 16px 10px' }}>
            <select className="input" aria-label="Filter by age group" value={ageFilter} onChange={e => setAgeFilter(e.target.value)} style={{ maxWidth: 200 }}>
              <option value="">All age groups</option>
              {bands.map(b => <option key={b.label} value={b.label}>{b.label}</option>)}
              <option value="Senior">Senior</option>
              <option value="__none">No date of birth</option>
            </select>
          </div>
        )}
        {loading ? (
          Array.from({ length: 8 }).map((_, i) => <PlayerRowSkeleton key={i} />)
        ) : players.length === 0 ? (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 14 }}>
            No active players found.
          </div>
        ) : (
          players.filter(pl => !ageFilter || (ageFilter === '__none' ? !pl.age_group : pl.age_group === ageFilter) || pl.selected).map((player, i, shown) => {
            // With a squad, two groups; the list is sorted so each is in one piece.
            const heading = hasSquad && shown[i - 1]?.in_squad !== player.in_squad ? (player.in_squad ? `${match?.team.name} squad` : 'Other players') : null
            const canAdd = !player.selected && selectedCount < xiSize
            const isClickable = player.selected || canAdd || player.avail_status === 'unavailable'
            const needsReason = player.selected && requireMembership && !player.is_member
            return (
              <div key={player.id}>
              {heading && <h3 style={{ margin: 0, padding: '14px 16px 6px', fontSize: 12, color: 'var(--muted)' }}>{heading}</h3>}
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
                {player.age_group && (
                  <span className={`sx-avail-pill ${player.over_age ? 'sx-avail-unavailable' : 'sx-avail-no_response'}`} data-testid="age-group">{player.age_group}</span>
                )}
                {match && ageLimit(match) && !player.age_group && (
                  <span className="sx-avail-pill sx-avail-no_response" data-testid="no-dob">No date of birth</span>
                )}
                {match && playsUp(player, match.team.category) && (
                  <span className="sx-avail-pill sx-avail-tentative" data-testid="plays-up">Junior playing up</span>
                )}
                {player.withdrawn && (
                  <span className="sx-avail-pill sx-avail-withdrawn">↩ Withdrawn</span>
                )}
                {player.announced && (
                  <span className="sx-avail-pill sx-avail-available">Announced</span>
                )}
                {membershipsOn && (
                  <span className={`sx-avail-pill ${player.is_member ? 'sx-avail-available' : 'sx-avail-no_response'}`}>
                    {player.is_member ? 'Member' : 'No membership'}
                  </span>
                )}
                <span className={`sx-avail-pill sx-avail-${player.avail_status}`}>
                  {player.avail_status === 'available' && '✓ Available'}
                  {player.avail_status === 'tentative' && '? Tentative'}
                  {player.avail_status === 'unavailable' && '✗ Unavailable'}
                  {player.avail_status === 'no_response' && '— No response'}
                </span>
              </div>
              {player.over_age && player.selected && (
                <div role="alert" data-testid="over-age" style={{ padding: '0 16px 10px 60px', fontSize: 12, color: 'rgb(var(--c-amber))' }}>
                  ⚠ {player.age_group} is older than {match && ageLimit(match)}, the limit for this match. You can still select them.
                </div>
              )}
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
