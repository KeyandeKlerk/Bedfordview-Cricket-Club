'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useEditor, EditorContent, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Link from '@tiptap/extension-link'
import Image from '@tiptap/extension-image'
import { createBrowserDb } from '@/lib/supabase/browser'
import { uploadImage } from '@/lib/db/content'
import { toDbError } from '@/lib/db/errors'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { resizeImageFile } from '@/lib/images/resize'

const AlignableImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: 'center',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-align') || 'center',
        renderHTML: (attributes: { align?: string }) => ({
          'data-align': attributes.align,
          class: `article-img align-${attributes.align ?? 'center'}`,
        }),
      },
    }
  },
})

type ArticleEditorProps = {
  value: string
  onChange: (html: string) => void
  /** Club is read-only: image uploads (button, drop, paste) are disabled. */
  readOnly?: boolean
}

/** Resizes, uploads and inserts an image; returns an error message instead of throwing. */
async function insertImageFile(editor: Editor, file: File): Promise<string | null> {
  if (!file.type.startsWith('image/')) return null
  let blob: Blob
  try {
    blob = await resizeImageFile(file)
  } catch (err) {
    return err instanceof Error ? err.message : 'Image processing failed.'
  }
  let url: string
  try {
    url = await uploadImage(createBrowserDb(), 'news-images', blob)
  } catch (err) {
    return `Image upload failed: ${toDbError(err).message}`
  }
  editor.chain().focus().setImage({ src: url, alt: file.name.replace(/\.[^.]+$/, '') }).run()
  return null
}

export default function ArticleEditor({ value, onChange, readOnly = false }: ArticleEditorProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const addImage = useCallback((ed: Editor, file: File) => {
    setImageError(null)
    void insertImageFile(ed, file).then(setImageError)
  }, [])
  const readOnlyRef = useRef(readOnly)
  useEffect(() => { readOnlyRef.current = readOnly }, [readOnly])

  // editorProps callbacks are created once by Tiptap, before `editor` exists —
  // a ref lets them reach the current editor instance without stale closures.
  const editorRef = useRef<Editor | null>(null)

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      Link.configure({ openOnClick: false, HTMLAttributes: { rel: 'noopener noreferrer' } }),
      AlignableImage,
    ],
    content: value,
    immediatelyRender: false,
    editable: !readOnly,
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    editorProps: {
      attributes: { 'aria-label': 'Article content', 'aria-multiline': 'true' },
      handleDrop: (_view, event) => {
        const file = event.dataTransfer?.files?.[0]
        if (!file || !file.type.startsWith('image/')) return false
        event.preventDefault()
        if (readOnlyRef.current) return true
        addImage(editorRef.current!, file)
        return true
      },
      handlePaste: (_view, event) => {
        const file = Array.from(event.clipboardData?.items ?? [])
          .find(item => item.type.startsWith('image/'))
          ?.getAsFile()
        if (!file) return false
        if (readOnlyRef.current) return true
        addImage(editorRef.current!, file)
        return true
      },
    },
  })

  useEffect(() => { editorRef.current = editor }, [editor])

  // Lock the text itself (not just the toolbar) while the club is read-only.
  useEffect(() => { if (editor && editor.isEditable === readOnly) editor.setEditable(!readOnly) }, [editor, readOnly])

  useEffect(() => {
    if (!editor) return
    if (editor.getHTML() !== value) {
      editor.commands.setContent(value, { emitUpdate: false })
    }
  }, [editor, value])

  const onPickImage = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file && editor && !readOnly) addImage(editor, file)
  }, [editor, readOnly, addImage])

  if (!editor) return null

  const setLink = () => {
    const url = window.prompt('Link URL:', editor.getAttributes('link').href ?? '')
    if (url === null) return
    if (url === '') { editor.chain().focus().unsetLink().run(); return }
    editor.chain().focus().setLink({ href: url }).run()
  }

  return (
    <>
      <style>{`
        .tiptap-toolbar {
          display: flex; flex-wrap: wrap; gap: 4px;
          padding: 8px; border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          border-bottom: none; border-radius: 8px 8px 0 0;
          background: rgb(var(--c-surface) / 0.6);
        }
        .tiptap-btn {
          font-family: 'Outfit', sans-serif; font-size: 12px; font-weight: 600;
          padding: 6px 10px; border-radius: 6px; border: 1px solid transparent;
          background: transparent; color: rgb(var(--c-ink-soft) / calc(0.7 * var(--ink-k))); cursor: pointer;
          transition: all 0.15s;
        }
        .tiptap-btn:hover { background: rgb(var(--c-blue-mid) / 0.12); color: rgb(var(--c-ink-soft)); }
        .tiptap-btn.is-active { background: rgb(var(--c-blue-mid) / 0.2); color: rgb(var(--c-blue-bright)); border-color: rgb(var(--c-blue-mid) / 0.3); }
        .tiptap-content {
          border: 1px solid rgb(var(--c-blue-mid) / 0.2); border-radius: 0 0 8px 8px;
          background: rgb(var(--c-surface) / 0.6); padding: 14px; min-height: 360px;
          color: rgb(var(--c-ink)); font-family: 'Outfit', sans-serif; font-size: 14px; line-height: 1.7;
        }
        .tiptap-content .ProseMirror { outline: none; min-height: 340px; }
        .tiptap-content p { margin: 0 0 1em 0; }
        .tiptap-content h2, .tiptap-content h3 { font-family: 'Syne', sans-serif; color: rgb(var(--c-ink-strong)); margin: 1em 0 0.5em; }
        .tiptap-content a { color: rgb(var(--c-sky)); }
        .tiptap-content img.article-img { max-width: 100%; border-radius: 8px; display: block; }
        .tiptap-content img.align-left { float: left; margin: 0 16px 12px 0; max-width: 45%; }
        .tiptap-content img.align-right { float: right; margin: 0 0 12px 16px; max-width: 45%; }
        .tiptap-content img.align-center { margin: 12px auto; }
        .tiptap-content img.align-full { width: 100%; margin: 12px 0; }
      `}</style>
      <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onPickImage} disabled={readOnly} />
      <div className="tiptap-toolbar">
        <button type="button" className={`tiptap-btn ${editor.isActive('bold') ? 'is-active' : ''}`} onClick={() => editor.chain().focus().toggleBold().run()}>Bold</button>
        <button type="button" className={`tiptap-btn ${editor.isActive('italic') ? 'is-active' : ''}`} onClick={() => editor.chain().focus().toggleItalic().run()}>Italic</button>
        <button type="button" className={`tiptap-btn ${editor.isActive('heading', { level: 2 }) ? 'is-active' : ''}`} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>H2</button>
        <button type="button" className={`tiptap-btn ${editor.isActive('heading', { level: 3 }) ? 'is-active' : ''}`} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>H3</button>
        <button type="button" className={`tiptap-btn ${editor.isActive('bulletList') ? 'is-active' : ''}`} onClick={() => editor.chain().focus().toggleBulletList().run()}>• List</button>
        <button type="button" className={`tiptap-btn ${editor.isActive('orderedList') ? 'is-active' : ''}`} onClick={() => editor.chain().focus().toggleOrderedList().run()}>1. List</button>
        <button type="button" className={`tiptap-btn ${editor.isActive('blockquote') ? 'is-active' : ''}`} onClick={() => editor.chain().focus().toggleBlockquote().run()}>Quote</button>
        <button type="button" className={`tiptap-btn ${editor.isActive('link') ? 'is-active' : ''}`} onClick={setLink}>Link</button>
        <button type="button" className="tiptap-btn" onClick={() => fileInputRef.current?.click()} disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>🖼 Image</button>
        {editor.isActive('image') && (
          <>
            <button type="button" className="tiptap-btn" onClick={() => editor.chain().focus().updateAttributes('image', { align: 'left' }).run()}>⯇ Left</button>
            <button type="button" className="tiptap-btn" onClick={() => editor.chain().focus().updateAttributes('image', { align: 'center' }).run()}>▬ Center</button>
            <button type="button" className="tiptap-btn" onClick={() => editor.chain().focus().updateAttributes('image', { align: 'right' }).run()}>⯈ Right</button>
            <button type="button" className="tiptap-btn" onClick={() => editor.chain().focus().updateAttributes('image', { align: 'full' }).run()}>⬛ Full</button>
          </>
        )}
        <button type="button" className="tiptap-btn" onClick={() => editor.chain().focus().undo().run()}>Undo</button>
        <button type="button" className="tiptap-btn" onClick={() => editor.chain().focus().redo().run()}>Redo</button>
      </div>
      {imageError && <p role="alert" style={{ color: 'rgb(var(--c-red-soft))', fontSize: 13, margin: '6px 0' }}>{imageError}</p>}
      <EditorContent editor={editor} className="tiptap-content" />
    </>
  )
}
