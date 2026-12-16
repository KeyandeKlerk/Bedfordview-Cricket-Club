import { STATUS_META } from '../_lib/types'
import { getInitials, formatSubmitted } from '../_lib/format'
import { PlayerRowSkeleton } from './PlayerRowSkeleton'
import type { DetailState } from '../_lib/useAvailabilityDetail'

export function PlayerResponses({ av }: { av: DetailState }) {
  const { loading, sortedRows, matches } = av
  return (
    <>
      <div className="avd-section-header">
        <span className="avd-section-label">Player Responses</span>
        <div className="avd-section-line" />
        {!loading && (
          <span className="badge badge-muted">{sortedRows.length}</span>
        )}
      </div>

      {loading ? (
        <div className="avd-player-list">
          {[1,2,3,4,5,6].map(i => <PlayerRowSkeleton key={i} />)}
        </div>
      ) : sortedRows.length === 0 ? (
        <div className="avd-empty" style={{ marginBottom: 36 }}>
          Nobody to show. Either no player who was asked has a login yet, or the teams asked have no squad.
        </div>
      ) : (
        <div className="avd-player-list">
          {sortedRows.map(({ player, response, status }) => {
            const meta = STATUS_META[status]
            return (
              <div key={player.id} className="avd-player-row">
                <div
                  className="avd-avatar"
                  style={{ background: meta.avatarColor }}
                  aria-hidden="true"
                >
                  {getInitials(player)}
                </div>
                <div className="avd-player-info">
                  <div className="avd-player-name">
                    {player.first_name} {player.last_name}
                  </div>
                  {response && response.match_id == null && matches.length > 1 && (
                    <div className="avd-player-sub">Answered for all matches</div>
                  )}
                  {!response && player.unreachable && (
                    <div className="avd-player-sub">No login or guardian: ask them yourself</div>
                  )}
                  {response?.note && (
                    <div className="avd-player-sub" title={response.note}>
                      &ldquo;{response.note}&rdquo;
                    </div>
                  )}
                </div>
                <div className="avd-player-right">
                  <span className={`badge ${meta.badgeClass}`}>
                    {meta.label}
                  </span>
                  {response && (
                    <span className="avd-player-time">
                      {formatSubmitted(response.submitted_at)}
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
