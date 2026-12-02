import type { EnquiryInput } from '@/lib/db/content'

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** Mirrors submit_enquiry limits. Returns an error message or null. */
export function validateEnquiry(i: EnquiryInput): string | null {
  if (!i.name.trim() || i.name.trim().length > 200) return 'Please enter your name (at most 200 characters).'
  const email = i.email.trim()
  if (email.length > 254 || !EMAIL_RE.test(email)) return 'Please enter a valid email address.'
  if (!i.message.trim() || i.message.length > 5000) return 'Please enter a message (at most 5000 characters).'
  if ((i.subject ?? '').length > 200) return 'The subject is too long (at most 200 characters).'
  if ((i.phone ?? '').length > 50) return 'The phone number is too long (at most 50 characters).'
  return null
}
