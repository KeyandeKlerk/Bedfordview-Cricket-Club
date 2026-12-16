import { READ_ONLY_HINT } from '@/lib/club-status'
import { AudiencePicker } from './AudiencePicker'
import { MatchPicker } from './MatchPicker'
import type { AvailabilityState } from '../_lib/useAvailabilityWindows'

export function CreateWindowForm({ av }: { av: AvailabilityState }) {
  const { readOnly, limited, ownTeams, squads, seasons, setShowForm, form, setForm, saving, formError, setFormError, formMatches, formMatchesLoading, formSelectedMatchIds, setFormSelectedMatchIds, handleCreate } = av
  return (
      <div className="av-form-panel">
        <div className="av-form-title">New Availability Window</div>
        {formError && (
          <div className="av-form-error">
            <span>&#9888;</span>
            {formError}
          </div>
        )}
        <form onSubmit={handleCreate} noValidate>
          <div className="av-form-grid">
            <div className="field av-form-title-field">
              <label htmlFor="av-title">Title</label>
              <input
                id="av-title"
                className="input"
                type="text"
                placeholder="e.g. Weekend 12–13 Apr"
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="av-season">Season</label>
              <select
                id="av-season"
                className="input select"
                value={form.season_id}
                onChange={e => setForm(f => ({ ...f, season_id: e.target.value }))}
                required
              >
                <option value="">Select season…</option>
                {seasons.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name}{s.is_active ? ' (active)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="av-start">Window Start</label>
              <input
                id="av-start"
                className="input"
                type="date"
                value={form.starts_on}
                onChange={e => setForm(f => ({ ...f, starts_on: e.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="av-end">Window End</label>
              <input
                id="av-end"
                className="input"
                type="date"
                value={form.ends_on}
                onChange={e => setForm(f => ({ ...f, ends_on: e.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="av-deadline">Response Deadline</label>
              <input
                id="av-deadline"
                className="input"
                type="datetime-local"
                value={form.deadline}
                onChange={e => setForm(f => ({ ...f, deadline: e.target.value }))}
                required
              />
            </div>
          </div>
          <AudiencePicker everyone={!limited} teams={ownTeams.filter(t => t.is_active)} squads={squads} value={form.team_ids} onChange={team_ids => setForm(f => ({ ...f, team_ids }))} />
          <MatchPicker
            matches={formMatches}
            loading={formMatchesLoading}
            selectedIds={formSelectedMatchIds}
            onToggle={id => setFormSelectedMatchIds(prev => {
              const next = new Set(prev)
              next.has(id) ? next.delete(id) : next.add(id)
              return next
            })}
          />
          <div className="av-form-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || readOnly}
              title={readOnly ? READ_ONLY_HINT : undefined}
            >
              {saving ? 'Saving…' : 'Create Window'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => { setShowForm(false); setFormError(null) }}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
  )
}
