'use client'
import { useId, useRef, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { uploadImage } from '@/lib/db/content'
import { toDbError } from '@/lib/db/errors'

interface Props {
  label: string
  value: string
  onChange: (url: string) => void
  /** MIME types offered in the picker (the club-assets bucket allows png, jpeg, webp, svg). */
  accept: string
  hint: string
  previewSize: number
  disabled?: boolean
  disabledTitle?: string
  onUploadingChange?: (uploading: boolean) => void
}

/** Uploads an image to the club-assets bucket and hands back its public URL (saved with the settings form). */
export default function ImageUploadField({ label, value, onChange, accept, hint, previewSize, disabled, disabledTitle, onUploadingChange }: Props) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleFile(file: File | undefined) {
    if (!file) return
    setUploading(true); onUploadingChange?.(true); setError(null)
    try {
      onChange(await uploadImage(createBrowserDb(), 'club-assets', file))
    } catch (e) { setError(toDbError(e).message) }
    setUploading(false); onUploadingChange?.(false)
    if (input.current) input.current.value = ''
  }

  return (
    <div>
      <label className="field-label" htmlFor={id}>{label}</label>
      {value && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt={`${label} preview`} className="logo-preview" style={{ width: previewSize, height: previewSize, marginTop: 0, marginBottom: 8 }} />
      )}
      <input
        ref={input} id={id} type="file" accept={accept}
        disabled={disabled || uploading} title={disabled ? disabledTitle : undefined}
        aria-describedby={`${id}-hint`}
        onChange={e => handleFile(e.target.files?.[0])}
        style={{ fontSize: 13, color: 'var(--muted)', maxWidth: '100%' }}
      />
      <div id={`${id}-hint`} style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
        {uploading ? 'Uploading…' : hint}
      </div>
      {error && <div role="alert" style={{ fontSize: 12, color: 'rgb(var(--c-red-soft))', marginTop: 4 }}>{error}</div>}
      {value && !uploading && (
        <button type="button" className="btn btn-ghost" style={{ marginTop: 6, padding: "4px 10px", fontSize: 12 }} disabled={disabled} title={disabled ? disabledTitle : undefined}
          onClick={() => onChange('')}>
          Remove
        </button>
      )}
    </div>
  )
}
