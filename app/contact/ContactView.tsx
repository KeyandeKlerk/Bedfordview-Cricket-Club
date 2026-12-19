'use client'
import { useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useWords } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { submitEnquiry } from '@/lib/db/content'
import { toDbError } from '@/lib/db/errors'
import { validateEnquiry } from '@/lib/contact'

type FormState = { name: string; email: string; phone: string; subject: string; message: string; hp_ref: string }
type SubmitState = 'idle' | 'submitting' | 'success' | 'error'

const SOCIAL: Record<string, { icon: string; label: string }> = {
  facebook: { icon: '📘', label: 'Facebook' },
  instagram: { icon: '📷', label: 'Instagram' },
  x: { icon: '✖', label: 'X' },
  youtube: { icon: '▶️', label: 'YouTube' },
  website: { icon: '🌐', label: 'Website' },
}

export default function ContactView({ email, address, socialLinks }: { email: string | null; address: string | null; socialLinks: [string, string][] }) {
  const w = useWords()
  const { readOnly } = useClubStatus()
  const [form, setForm] = useState<FormState>({ name: '', email: '', phone: '', subject: '', message: '', hp_ref: '' })
  const [submitState, setSubmitState] = useState<SubmitState>('idle')
  const [error, setError] = useState('')

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    setForm(f => ({ ...f, [e.target.name]: e.target.value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    // Honeypot: real people never see or fill this field. Pretend it worked, send nothing.
    if (form.hp_ref.trim() !== '') {
      setSubmitState('success')
      return
    }
    const input = { name: form.name, email: form.email, phone: form.phone, subject: form.subject, message: form.message }
    const invalid = validateEnquiry(input)
    if (invalid) {
      setError(invalid)
      setSubmitState('error')
      return
    }
    setSubmitState('submitting')
    try {
      // Browser client so the RPC's rate limit keys on the sender, not the server.
      await submitEnquiry(createBrowserDb(), input)
      setSubmitState('success')
    } catch (err) {
      setError(toDbError(err).message)
      setSubmitState('error')
    }
  }

  return (
    <>
      <style>{`
        .page-hero {
          padding: calc(var(--nav-h) + 60px) 0 60px;
          text-align: center;
        }
        .page-hero h1 {
          font-family: 'Syne', sans-serif;
          font-size: clamp(40px, 7vw, 72px);
          font-weight: 800;
          color: rgb(var(--c-ink-strong));
          letter-spacing: -0.03em;
          margin: 12px 0 16px;
        }
        .page-hero-sub {
          font-family: 'Outfit', sans-serif;
          font-size: 17px;
          color: rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k)));
          max-width: 480px;
          margin: 0 auto;
          line-height: 1.65;
        }
        .contact-body {
          max-width: 1200px;
          margin: 0 auto;
          padding: 0 24px 80px;
        }
        .contact-grid {
          display: grid;
          grid-template-columns: 1fr 1.4fr;
          gap: 28px;
          align-items: start;
        }
        @media (max-width: 768px) {
          .contact-grid { grid-template-columns: 1fr; }
          .page-hero { padding-top: calc(var(--nav-h) + 36px); }
          .page-hero-sub { font-size: 15px; }
        }
        .contact-info, .contact-form-panel { padding: 28px; }
        .contact-info-header {
          font-family: 'Syne', sans-serif;
          font-size: 16px;
          font-weight: 800;
          color: rgb(var(--c-ink));
          letter-spacing: -0.01em;
          margin-bottom: 24px;
          padding-bottom: 16px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.12);
        }
        .contact-item {
          display: flex;
          gap: 14px;
          align-items: flex-start;
          padding: 14px 0;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.07);
        }
        .contact-item:last-child { border-bottom: none; }
        .contact-item-icon {
          width: 38px; height: 38px;
          border-radius: 9px;
          background: rgba(37,99,235,0.12);
          border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          display: flex; align-items: center; justify-content: center;
          font-size: 16px; flex-shrink: 0;
        }
        .contact-item-label {
          font-family: 'Outfit', sans-serif;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.15em;
          text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k)));
          margin-bottom: 4px;
        }
        .contact-item-value {
          font-family: 'Outfit', sans-serif;
          font-size: 14px;
          color: rgb(var(--c-ink-soft));
          text-decoration: none;
          line-height: 1.5;
          transition: color 0.15s;
        }
        a.contact-item-value:hover { color: rgb(var(--c-blue-bright)); }
        .contact-item-value.plain { color: rgb(var(--c-ink-soft) / calc(0.7 * var(--ink-k))); }
        .contact-form-panel .field {
          margin-bottom: 18px;
        }
        .contact-form-panel label {
          display: block;
          font-family: 'Outfit', sans-serif;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
          margin-bottom: 8px;
        }
        .contact-textarea {
          min-height: 120px;
          resize: vertical;
        }
        .contact-error {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 10px 14px;
          border-radius: 8px;
          background: rgb(var(--c-red) / 0.08);
          border: 1px solid rgb(var(--c-red) / 0.25);
          font-family: 'Outfit', sans-serif;
          font-size: 13px;
          color: rgb(var(--c-red-soft));
          margin-bottom: 16px;
        }
        .contact-success {
          text-align: center;
          padding: 40px 20px;
        }
        .success-icon {
          width: 56px; height: 56px;
          border-radius: 50%;
          background: rgb(var(--c-green) / 0.12);
          border: 1px solid rgb(var(--c-green) / 0.3);
          display: flex; align-items: center; justify-content: center;
          font-size: 24px; color: rgb(var(--c-green-bright));
          margin: 0 auto 20px;
        }
        .success-title {
          font-family: 'Syne', sans-serif;
          font-size: 22px;
          font-weight: 800;
          color: rgb(var(--c-ink));
          margin-bottom: 10px;
        }
        .contact-success p {
          font-family: 'Outfit', sans-serif;
          font-size: 14px;
          color: rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k)));
        }
      `}</style>

      <div className="page-hero">
        <div className="container">
          <div className="section-label">Get in Touch</div>
          <h1>Contact Us</h1>
          <p className="page-hero-sub">
            Questions about joining, upcoming matches, or anything else — we&apos;d love to hear from you.
          </p>
        </div>
      </div>

      <div className="contact-body">
        <div className="contact-grid">
          {/* LEFT: Club Info */}
          <div className="card contact-info">
            <div className="contact-info-header">{w.Org} Information</div>

            {email ? (
              <div className="contact-item">
                <div className="contact-item-icon">📧</div>
                <div>
                  <div className="contact-item-label">Email</div>
                  <a href={`mailto:${email}`} className="contact-item-value">{email}</a>
                </div>
              </div>
            ) : null}

            {address && (
              <div className="contact-item">
                <div className="contact-item-icon">📍</div>
                <div>
                  <div className="contact-item-label">Address</div>
                  <div className="contact-item-value plain" style={{ whiteSpace: 'pre-line' }}>{address}</div>
                </div>
              </div>
            )}

            {socialLinks.filter(([k]) => SOCIAL[k]).map(([k, url]) => (
              <div className="contact-item" key={k}>
                <div className="contact-item-icon">{SOCIAL[k].icon}</div>
                <div>
                  <div className="contact-item-label">{SOCIAL[k].label}</div>
                  <a href={url} target="_blank" rel="noopener noreferrer" className="contact-item-value">{url.replace(/^https:\/\/(www\.)?/, '')}</a>
                </div>
              </div>
            ))}

            {!email && !address && socialLinks.length === 0 && (
              <div className="contact-item">
                <div className="contact-item-value plain">Use the form to send us a message.</div>
              </div>
            )}
          </div>

          {/* RIGHT: Contact Form */}
          <div className="card contact-form-panel">
            <div className="contact-info-header">Send a Message</div>

            {submitState === 'success' ? (
              <div className="contact-success">
                <div className="success-icon">✓</div>
                <div className="success-title">Message Sent!</div>
                <p>Thanks! We&apos;ll be in touch soon.</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate>
                {submitState === 'error' && (
                  <div className="contact-error">
                    {error}
                  </div>
                )}
                <div className="field">
                  <label htmlFor="name">Name</label>
                  <input
                    id="name"
                    name="name"
                    type="text"
                    className="input"
                    placeholder="Your name"
                    value={form.name}
                    onChange={handleChange}
                    disabled={submitState === 'submitting'}
                  />
                </div>
                <div className="field">
                  <label htmlFor="email">Email</label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    className="input"
                    placeholder="your@email.com"
                    value={form.email}
                    onChange={handleChange}
                    disabled={submitState === 'submitting'}
                  />
                </div>
                <div className="field">
                  <label htmlFor="phone">Phone (optional)</label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    className="input"
                    placeholder="082 000 0000"
                    value={form.phone}
                    onChange={handleChange}
                    disabled={submitState === 'submitting'}
                  />
                </div>
                <div className="field">
                  <label htmlFor="subject">Subject (optional)</label>
                  <input
                    id="subject"
                    name="subject"
                    type="text"
                    className="input"
                    placeholder="What is this about?"
                    value={form.subject}
                    onChange={handleChange}
                    disabled={submitState === 'submitting'}
                  />
                </div>
                <div className="field">
                  <label htmlFor="message">Message</label>
                  <textarea
                    id="message"
                    name="message"
                    className="input contact-textarea"
                    placeholder="What would you like to say?"
                    value={form.message}
                    onChange={handleChange}
                    disabled={submitState === 'submitting'}
                  />
                </div>
                {/* Honeypot: hidden from people and assistive tech; bots fill it in. */}
                <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                  {/* Not a name browsers autofill (a "website" field gets filled by password managers and drops real enquiries). */}
                  <label htmlFor="hp_ref">Leave this field empty</label>
                  <input id="hp_ref" name="hp_ref" type="text" tabIndex={-1} autoComplete="off" value={form.hp_ref} onChange={handleChange} />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitState === 'submitting' || readOnly}
                  title={readOnly ? READ_ONLY_HINT : undefined}
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  {submitState === 'submitting' ? 'Sending…' : 'Send Message'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
