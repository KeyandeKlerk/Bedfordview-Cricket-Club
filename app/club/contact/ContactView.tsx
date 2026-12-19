'use client'
import { useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useWords } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { submitEnquiry } from '@/lib/db/content'
import { toDbError } from '@/lib/db/errors'
import { validateEnquiry } from '@/lib/contact'
import PageHeader from '@/components/ui/PageHeader'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Icon from '@/components/ui/Icon'
import { Input } from '@/components/ui/Field'
import s from './contact.module.css'

type FormState = { name: string; email: string; phone: string; subject: string; message: string; hp_ref: string }
type SubmitState = 'idle' | 'submitting' | 'success' | 'error'

const SOCIAL: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', x: 'X', youtube: 'YouTube', website: 'Website' }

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

  const busy = submitState === 'submitting'
  return (
    <div className="page">
      <div className="container" style={{ paddingBottom: 80 }}>
        <PageHeader title="Contact us" description={`Questions about joining, matches or anything else: send the ${w.org} a message.`}
          back={{ href: '/club', label: w.Org }} />
        <div className={s.grid}>
          <Card as="section" className={s.panel}>
            <h2 className={s.heading}>Send a message</h2>
            {submitState === 'success' ? (
              <div className={s.success} role="status">
                <Icon name="check" size={28} />
                <p className={s.successTitle}>Message sent</p>
                <p>Thanks! We&apos;ll be in touch soon.</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className={s.form}>
                {submitState === 'error' && <p className={s.error} role="alert">{error}</p>}
                <Input label="Name" name="name" placeholder="Your name" autoComplete="name" value={form.name} onChange={handleChange} disabled={busy} />
                <Input label="Email" name="email" type="email" placeholder="your@email.com" autoComplete="email" value={form.email} onChange={handleChange} disabled={busy} />
                <Input label="Phone (optional)" name="phone" type="tel" placeholder="Your phone number" autoComplete="tel" value={form.phone} onChange={handleChange} disabled={busy} />
                <Input label="Subject (optional)" name="subject" placeholder="What is this about?" value={form.subject} onChange={handleChange} disabled={busy} />
                <div className={s.field}>
                  <label htmlFor="message" className={s.label}>Message</label>
                  <textarea id="message" name="message" className={s.textarea} placeholder="What would you like to say?" value={form.message} onChange={handleChange} disabled={busy} />
                </div>
                {/* Honeypot: hidden from people and assistive tech; bots fill it in. */}
                <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                  {/* Not a name browsers autofill (a "website" field gets filled by password managers and drops real enquiries). */}
                  <label htmlFor="hp_ref">Leave this field empty</label>
                  <input id="hp_ref" name="hp_ref" type="text" tabIndex={-1} autoComplete="off" value={form.hp_ref} onChange={handleChange} />
                </div>
                <Button type="submit" variant="primary" size="lg" className={s.submit} loading={busy} disabled={busy || readOnly} disabledReason={readOnly ? READ_ONLY_HINT : null}>
                  {busy ? 'Sending…' : 'Send message'}
                </Button>
              </form>
            )}
          </Card>
          <Card as="section" className={s.panel}>
            <h2 className={s.heading}>Find us</h2>
            <ul className={s.list}>
              {email && (
                <li><Icon name="mail" size={20} /><span><span className={s.itemLabel}>Email</span><a href={`mailto:${email}`}>{email}</a></span></li>
              )}
              {address && (
                <li><Icon name="map-pin" size={20} /><span><span className={s.itemLabel}>Address</span><span style={{ whiteSpace: 'pre-line' }}>{address}</span></span></li>
              )}
              {socialLinks.filter(([k]) => SOCIAL[k]).map(([k, url]) => (
                <li key={k}><Icon name="external" size={20} /><span><span className={s.itemLabel}>{SOCIAL[k]}</span>
                  <a href={url} target="_blank" rel="noopener noreferrer">{url.replace(/^https:\/\/(www\.)?/, '')}</a></span></li>
              ))}
              {!email && !address && socialLinks.length === 0 && <li><span>Use the form to send us a message.</span></li>}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  )
}
