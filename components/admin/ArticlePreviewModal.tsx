'use client'

import { useEffect, useRef } from 'react'
import { sanitizeArticleHtml } from '@/lib/content/sanitize'
import { useDialogA11y } from '@/components/ui/useDialogA11y'
import ArticleView from '@/components/ArticleView'

type ArticlePreviewModalProps = {
  title: string
  category: string
  featuredImageUrl: string | null
  featuredImageAlt: string
  content: string
  matchId: string
  onClose: () => void
}

function formatPreviewDate(d: Date) {
  return d.toLocaleDateString('en-ZA', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
}

export default function ArticlePreviewModal({
  title,
  category,
  featuredImageUrl,
  featuredImageAlt,
  content,
  matchId,
  onClose,
}: ArticlePreviewModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose)

  useEffect(() => {
    closeButtonRef.current?.focus()
  }, [])

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Article preview" tabIndex={-1}
      style={{ position: 'fixed', inset: 0, background: 'rgb(var(--c-bg))', zIndex: 300, overflowY: 'auto' }}>
      <div
        style={{
          position: 'sticky', top: 0, zIndex: 301,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '12px 20px',
          background: 'rgba(37,99,235,0.95)',
          borderBottom: '1px solid rgb(var(--c-blue-mid) / 0.4)',
          fontFamily: 'Outfit, sans-serif', fontSize: 13, fontWeight: 700,
          color: '#fff', letterSpacing: '0.05em', textTransform: 'uppercase',
        }}
      >
        <span>Preview — not saved or published</span>
        <button
          ref={closeButtonRef}
          aria-label="Close preview"
          onClick={onClose}
          style={{
            background: 'none', border: '1px solid rgba(255,255,255,0.4)', borderRadius: 6,
            color: '#fff', fontSize: 13, fontWeight: 700, padding: '6px 12px', cursor: 'pointer',
            textTransform: 'none', letterSpacing: 'normal',
          }}
        >
          × Close Preview
        </button>
      </div>
      <ArticleView
        title={title}
        category={category || null}
        dateLabel={formatPreviewDate(new Date())}
        featuredImageUrl={featuredImageUrl}
        featuredImageAlt={featuredImageAlt || null}
        bodyHtml={sanitizeArticleHtml(content)}
        matchId={matchId || null}
      />
    </div>
  )
}
