import { READ_ONLY_HINT } from '@/lib/club-status'
import { OTHER_PLAYER_HINT } from '@/lib/coach-teams'
import NoTeamYet from '@/components/NoTeamYet'
import { getInitials } from '../_lib/players'
import { PlayerSkeleton } from './PlayerSkeleton'
import type { PlayersState } from '../_lib/usePlayersAdmin'
import { useWords } from '@/components/layout/SessionProvider'

export function PlayersList({ pa }: { pa: PlayersState }) {
  const w = useWords()
  const { readOnly, ro, roNew, canChange, tab, setTab, pendingCount, loading, hasMore, page, setPage, listError, actioning, setDeactivateTarget, search, setSearch, load, openNew, openEdit, activate, reject, visiblePlayers, ageGroups, bands, ageFilter, setAgeFilter } = pa
  return (
      <div className="container" style={{ paddingTop: 24 }}>

        <NoTeamYet />
        <div className="ap-stats" role="tablist">
          <button role="tab" aria-selected={tab === 'active'} className={`ap-toggle${tab === 'active' ? ' active' : ''}`} onClick={() => setTab('active')}>Active</button>
          <button role="tab" aria-selected={tab === 'pending'} className={`ap-toggle${tab === 'pending' ? ' active' : ''}`} onClick={() => setTab('pending')}>
            Inactive{pendingCount > 0 ? ` (${pendingCount})` : ''}
          </button>
        </div>

        <div className="ap-controls">
          <div className="ap-search-wrap">
            <span className="ap-search-icon">⌕</span>
            <input
              className="ap-search"
              type="search"
              aria-label={`Search ${w.people} by name`} placeholder="Search by name…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <select className="ap-select" aria-label="Filter by age group" value={ageFilter} onChange={e => setAgeFilter(e.target.value)} style={{ maxWidth: 170 }}>
            <option value="">All age groups</option>
            {bands.map(b => <option key={b.label} value={b.label}>{b.label}</option>)}
            <option value="Senior">Senior</option>
            <option value="__none">No date of birth</option>
          </select>
        </div>

        {listError && <div role="alert" style={{ fontSize: 12, color: 'rgb(var(--c-red-soft))', marginBottom: 12 }}>{listError}</div>}

        {loading ? (
          <>{[...Array(5)].map((_, i) => <PlayerSkeleton key={i} />)}</>
        ) : visiblePlayers.length === 0 ? (
          <div className="ap-empty">
            {tab === 'pending' ? <>No inactive {w.people}.</>
              : search
              ? <>No {w.people} match &ldquo;{search}&rdquo;.</>
              : <><button onClick={openNew} {...roNew} style={{ color: 'var(--blue-mid)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: 14 }}>Add the first player →</button></>
            }
          </div>
        ) : (
          visiblePlayers.map(p => {
            return (
              <div key={p.id} data-testid="player-row" className={`ap-player-row${p.is_active ? '' : ' inactive'}`}>
                <div className="ap-avatar">{getInitials(p)}</div>

                <div className="ap-player-info">
                  <div className="ap-player-name">
                    {p.first_name} {p.last_name}
                    {p.is_junior && <span className="ap-player-nick"> (junior)</span>}
                    {ageGroups.get(p.id)?.age_group && <span className="badge badge-blue" data-testid="age-group" style={{ marginLeft: 8, fontSize: 10 }}>{ageGroups.get(p.id)!.age_group}</span>}
                    {ageGroups.get(p.id)?.flag_mismatch && <span className="badge badge-gold" data-testid="age-flag-mismatch" style={{ marginLeft: 6, fontSize: 10 }} title="The date of birth and the junior flag disagree">Check junior flag</span>}
                    {p.is_junior && p.awaiting_consent && <span className="badge badge-gold" style={{ marginLeft: 6, fontSize: 10 }} title="Visitors see “Junior player” until a parent or guardian agrees">Waiting for guardian</span>}
                  </div>
                  <div className="ap-player-meta">
                    {p.batting_style && <span>{p.batting_style}</span>}
                    {p.batting_style && p.bowling_style && <span className="ap-player-meta-sep" />}
                    {p.bowling_style && <span>{p.bowling_style}</span>}
                    {!p.batting_style && !p.bowling_style && <span style={{ opacity: 0.45 }}>No style set</span>}
                  </div>

                </div>

                <div className="ap-player-actions">
                  {!canChange(p) ? (
                    <span style={{ fontSize: 12, color: 'var(--muted)' }} title={OTHER_PLAYER_HINT}>Another team’s {w.person}</span>
                  ) : tab === 'pending' ? (
                    <>
                      <button className="btn btn-primary" style={{ fontSize: 12, padding: '5px 14px', minHeight: 30 }}
                        disabled={readOnly || !!actioning} title={readOnly ? READ_ONLY_HINT : undefined} onClick={() => activate(p)}>
                        {actioning === `activate:${p.id}` ? '…' : 'Activate'}
                      </button>
                      <button className="ap-row-btn danger" disabled={readOnly || !!actioning} title={readOnly ? READ_ONLY_HINT : undefined} onClick={() => reject(p)}>
                        {actioning === `reject:${p.id}` ? '…' : 'Reject'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button className="ap-row-btn" onClick={() => openEdit(p)} {...ro}>Edit</button>
                      <button className="ap-row-btn danger" onClick={() => setDeactivateTarget(p)} {...ro}>Deactivate</button>
                    </>
                  )}
                </div>
              </div>
            )
          })
        )}
        {hasMore && !loading && (
          <button className="btn btn-ghost" style={{ marginTop: 16 }} onClick={() => { setPage(page + 1); load(tab, page + 1) }}>Load more</button>
        )}
      </div>
  )
}
