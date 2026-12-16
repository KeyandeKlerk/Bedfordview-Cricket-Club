import { useState, useId } from 'react'
import Link from 'next/link'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useSession } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { hasCapability } from '@/lib/db/session'
import { coachesTeam, ownsRequest } from '@/lib/coach-teams'
import { deleteWindow, listUnlinkedUpcomingMatches, listWindowMatches, setMatchesWindow, updateWindow } from '@/lib/db/availability'
import type { Match, AvailabilityWindow } from '../_lib/types'
import { toDatetimeLocal, formatDateRange, formatDeadline, isOpen } from '../_lib/format'
import { MatchPicker } from './MatchPicker'

export function WindowCard({
  window: w,
  asked,
  onUpdate,
  onDelete,
}: {
  window: AvailabilityWindow
  /** Who it was sent to. */
  asked: string
  onUpdate: (updated: AvailabilityWindow) => void
  onDelete: (id: string) => void
}) {
  const uid = useId()
  const { readOnly } = useClubStatus()
  const session = useSession()
  const isAdmin = hasCapability(session, 'admin')
  const canEdit = ownsRequest(session, w.team_ids)
  const roProps = { disabled: readOnly, title: readOnly ? READ_ONLY_HINT : undefined }
  const open = isOpen(w.deadline)
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const [editForm, setEditForm] = useState({
    title: w.title,
    starts_on: w.starts_on,
    ends_on: w.ends_on,
    deadline: toDatetimeLocal(w.deadline),
  })
  const [editMatches, setEditMatches] = useState<Match[]>([])
  const [editMatchesLoading, setEditMatchesLoading] = useState(false)
  const [editSelectedMatchIds, setEditSelectedMatchIds] = useState<Set<string>>(new Set())
  const [originalLinkedIds, setOriginalLinkedIds] = useState<Set<string>>(new Set())

  async function openEdit() {
    setEditForm({
      title: w.title,
      starts_on: w.starts_on,
      ends_on: w.ends_on,
      deadline: toDatetimeLocal(w.deadline),
    })
    setEditError(null)
    setConfirmDelete(false)
    setEditing(true)
    setEditMatchesLoading(true)
    try {
      const db = createBrowserDb()
      const [linked, unlinked] = await Promise.all([listWindowMatches(db, w.id), listUnlinkedUpcomingMatches(db)])
      const linkedIds = new Set(linked.map(m => m.id))
      setEditMatches([...linked, ...unlinked].filter(m => coachesTeam(session, m.team.id)))
      setEditSelectedMatchIds(new Set(linkedIds))
      setOriginalLinkedIds(new Set(linkedIds))
    } catch (e) { setEditError(toDbError(e).message) }
    setEditMatchesLoading(false)
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setEditError(null)
    if (!editForm.title.trim() || !editForm.starts_on || !editForm.ends_on || !editForm.deadline) {
      setEditError('All fields are required.')
      return
    }
    if (new Date(editForm.ends_on) < new Date(editForm.starts_on)) {
      setEditError('End date must be on or after start date.')
      return
    }
    setSaving(true)
    try {
      const db = createBrowserDb()
      const data = await updateWindow(db, w.id, {
        title: editForm.title.trim(),
        starts_on: editForm.starts_on,
        ends_on: editForm.ends_on,
        deadline: new Date(editForm.deadline).toISOString(),
      })
      const toLink = [...editSelectedMatchIds].filter(id => !originalLinkedIds.has(id))
      const toUnlink = [...originalLinkedIds].filter(id => !editSelectedMatchIds.has(id))
      await Promise.all([setMatchesWindow(db, toLink, w.id), setMatchesWindow(db, toUnlink, null)])
      onUpdate({ ...w, ...data })
      setEditing(false)
    } catch (err) { setEditError(toDbError(err).message) }
    setSaving(false)
  }

  async function handleDelete() {
    setDeleting(true)
    try {
      // Linked matches are detached by the FK (on delete set null); responses cascade.
      await deleteWindow(createBrowserDb(), w.id)
      onDelete(w.id)
    } catch (err) { setEditError(toDbError(err).message); setConfirmDelete(false) }
    setDeleting(false)
  }

  return (
    <div className={`av-card${open ? ' open' : ''}`}>
      {editing ? (
        <>
          {editError && (
            <div className="av-form-error" style={{ marginBottom: 14 }}>
              <span>&#9888;</span> {editError}
            </div>
          )}
          <form onSubmit={handleSave} noValidate>
            <div className="av-form-grid" style={{ marginBottom: 14 }}>
              <div className="field av-form-title-field">
                <label htmlFor={`${uid}-1`}>Title</label>
                <input id={`${uid}-1`}
                  className="input"
                  type="text"
                  value={editForm.title}
                  onChange={e => setEditForm(f => ({ ...f, title: e.target.value }))}
                  required
                />
              </div>
              <div className="field">
                <label>Season</label>
                <div className="input" style={{ opacity: 0.7 }}>{w.season?.name ?? '—'}</div>
              </div>
              <div className="field">
                <label htmlFor={`${uid}-2`}>Window Start</label>
                <input id={`${uid}-2`}
                  className="input"
                  type="date"
                  value={editForm.starts_on}
                  onChange={e => setEditForm(f => ({ ...f, starts_on: e.target.value }))}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor={`${uid}-3`}>Window End</label>
                <input id={`${uid}-3`}
                  className="input"
                  type="date"
                  value={editForm.ends_on}
                  onChange={e => setEditForm(f => ({ ...f, ends_on: e.target.value }))}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor={`${uid}-4`}>Response Deadline</label>
                <input id={`${uid}-4`}
                  className="input"
                  type="datetime-local"
                  value={editForm.deadline}
                  onChange={e => setEditForm(f => ({ ...f, deadline: e.target.value }))}
                  required
                />
              </div>
            </div>
            <MatchPicker
              matches={editMatches}
              loading={editMatchesLoading}
              selectedIds={editSelectedMatchIds}
              onToggle={id => setEditSelectedMatchIds(prev => {
                const next = new Set(prev)
                next.has(id) ? next.delete(id) : next.add(id)
                return next
              })}
            />
            <div className="av-form-actions">
              <button type="submit" className="btn btn-primary" disabled={saving || readOnly} title={readOnly ? READ_ONLY_HINT : undefined} style={{ fontSize: 13, padding: '10px 18px', minHeight: 40 }}>
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)} style={{ fontSize: 13, padding: '10px 18px', minHeight: 40 }}>
                Cancel
              </button>
            </div>
          </form>
        </>
      ) : (
        <>
          <div className="av-card-header">
            <div className="av-card-title">{w.title}</div>
            <div className="av-card-badges">
              {w.season && (
                <span className="badge badge-blue">{w.season.name}</span>
              )}
              <span className={`badge ${open ? 'badge-green' : 'badge-muted'}`}>
                {open ? 'Open' : 'Closed'}
              </span>
            </div>
          </div>
          <div className="av-card-meta">
            <div className="av-card-meta-row">
              <span className="av-card-meta-icon">&#128197;</span>
              <span>{formatDateRange(w.starts_on, w.ends_on)}</span>
              <span data-testid="asked">Asked: {asked}</span>
            </div>
            <div className="av-card-meta-row">
              <span className="av-card-meta-icon">&#9201;</span>
              <span style={{ color: open ? 'rgb(var(--c-ink-soft) / calc(0.75 * var(--ink-k)))' : 'rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)))' }}>
                {open ? 'Closes' : 'Closed'} {formatDeadline(w.deadline)}
              </span>
            </div>
          </div>
          {editError && (
            <div className="av-form-error" style={{ marginBottom: 14 }}>
              <span>&#9888;</span> {editError}
            </div>
          )}
          {confirmDelete ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px', background: 'rgb(var(--c-red) / 0.07)', border: '1px solid rgb(var(--c-red) / 0.22)', borderRadius: 8 }}>
              <span style={{ fontSize: 13, color: 'rgb(var(--c-red-soft))', flex: 1 }}>Delete this window and all responses?</span>
              <button
                className="btn"
                style={{ fontSize: 12, padding: '7px 14px', minHeight: 34, background: 'rgb(var(--c-red) / 0.18)', color: 'rgb(var(--c-red-soft))', border: '1px solid rgb(var(--c-red) / 0.35)' }}
                onClick={handleDelete}
                disabled={deleting || readOnly}
                title={readOnly ? READ_ONLY_HINT : undefined}
              >
                {deleting ? 'Deleting…' : 'Confirm Delete'}
              </button>
              <button className="btn btn-ghost" style={{ fontSize: 12, padding: '7px 14px', minHeight: 34 }} onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <div className="av-card-actions">
              <Link
                href={`/admin/availability/${w.id}`}
                className="btn btn-primary"
                style={{ fontSize: 13, padding: '10px 18px', minHeight: 40 }}
              >
                View Responses &rarr;
              </Link>
              {canEdit && (
                <button
                  className="btn btn-ghost"
                  style={{ fontSize: 13, padding: '10px 18px', minHeight: 40 }}
                  onClick={openEdit}
                  {...roProps}
                >
                  Edit
                </button>
              )}
              {isAdmin && (
                <button
                  className="btn btn-ghost"
                  style={{ fontSize: 13, padding: '10px 18px', minHeight: 40, color: 'rgb(var(--c-red-soft))', borderColor: 'rgb(var(--c-red) / 0.25)' }}
                  onClick={() => { setEditError(null); setConfirmDelete(true) }}
                  {...roProps}
                >
                  Delete
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
