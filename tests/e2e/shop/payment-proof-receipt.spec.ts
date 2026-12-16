import { test, expect } from '@playwright/test'
import { createOrder, listProducts } from '@/lib/db/commerce'
import { anonDbWithHeaders } from '../../integration/helpers'
import { latestMailText, uniqueEmail } from '../helpers/mail'
import { ANON_STATE } from '../helpers/personas'

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')

/**
 * guest_proof_to_reconciled_receipt: a guest holding only their order link uploads a proof of payment (PDF) on
 * /order?token=; shop staff (this project's persona) see the "Proof uploaded" badge and filter, open the file, mark
 * the order paid with a different amount (a note is then required), find it in the reconciliation view, and the
 * guest's receipt (outbox → Mailpit) carries the amount, method and bank reference.
 */
test('guest uploads proof → shop opens it, marks paid with details → receipt emailed, reconciled', async ({ page, browser }) => {
  test.setTimeout(180_000)
  const email = uniqueEmail('proof')
  // A random client IP keeps repeated runs under the per-IP order limit.
  const anon = anonDbWithHeaders({ 'x-client-ip': `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` })
  const kit = (await listProducts(anon)).find((p) => p.category === 'kit' && (p.sizes?.length ?? 0) > 0)!
  const order = await createOrder(anon, [{ product_id: kit.id, size: kit.sizes![0], qty: 1 }], { name: 'Proof Guest', email })
  const ref = order.reference

  // Guest: upload, then a bad file is refused with a message.
  const guestCtx = await browser.newContext({ storageState: ANON_STATE })
  const guest = await guestCtx.newPage()
  await guest.goto(`/order?token=${order.guestAccessToken}`)
  await expect(guest.getByTestId('proof-card')).toBeVisible()
  await guest.getByTestId('proof-input').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') })
  await expect(guest.getByTestId('proof-error')).toContainText('PDF, JPEG or PNG')
  await guest.getByTestId('proof-input').setInputFiles({ name: 'proof.pdf', mimeType: 'application/pdf', buffer: PDF })
  await expect(guest.getByTestId('proof-status')).toContainText('Proof received')
  await guest.reload()
  await expect(guest.getByTestId('proof-status')).toContainText('Proof received')
  await expect(guest.getByText('Replace proof')).toBeVisible()
  await guestCtx.close()

  // Shop: badge, filter, open the proof.
  await page.goto('/admin/orders')
  const row = page.locator('tr:has(.ord-ref)', { hasText: ref })
  await expect(row.getByTestId('proof-badge')).toBeVisible()
  await page.getByRole('button', { name: /Proof uploaded \(\d+\)/ }).click()
  await expect(row).toBeVisible()
  await row.locator('td').first().click() // expand
  // The proof opens in a new tab through a signed URL. A PDF may be handed to the browser as a download (headless
  // Chromium), which aborts the page load, so the request itself is the evidence.
  const signed: string[] = []
  page.context().on('request', (r) => { if (/\/storage\/v1\/object\/sign\/payment-proofs\/.+token=/.test(r.url())) signed.push(r.url()) })
  const [popup] = await Promise.all([
    page.context().waitForEvent('page'),
    page.locator('[data-testid=proof-open]:visible').click(),
  ])
  await expect.poll(() => signed.length, { timeout: 15_000 }).toBeGreaterThan(0)
  await popup.close()
  await page.getByRole('button', { name: /Proof uploaded \(\d+\)/ }).click() // filter off

  // Mark paid: a different amount needs a note.
  await row.getByRole('button', { name: 'Mark Paid' }).click()
  const form = page.getByRole('group', { name: `Mark ${ref} paid` })
  const total = kit.price_cents
  await form.getByLabel('Amount received').fill(((total - 1000) / 100).toFixed(2))
  await expect(form.getByRole('button', { name: 'Confirm paid' })).toBeDisabled()
  await form.getByLabel(/Why does it differ/).fill('Bank fee deducted')
  await form.getByLabel('Method').selectOption('eft')
  await form.getByLabel('Bank reference').fill(`FNB-${ref}`)
  await form.getByRole('button', { name: 'Confirm paid' }).click()
  await expect(row).toContainText('Paid')
  await expect(row).not.toContainText('Pending payment')

  // Receipt to the guest: amount actually received, method, date, bank reference, link hint.
  const mail = await latestMailText(email, new RegExp(`Receipt for order ${ref}`))
  expect(mail).toContain(`Order: ${ref}`)
  expect(mail).toMatch(new RegExp(`Amount received: R\\s?${Math.floor((total - 1000) / 100)}`))
  expect(mail).toContain('Payment method: EFT')
  expect(mail).toContain(`Payment reference: FNB-${ref}`)
  expect(mail).toMatch(/Date received: \d{1,2} \w{3} \d{4}/)

  // Reconciliation: the payment shows with its variance and the payments CSV link filters on payment date.
  await page.getByRole('button', { name: 'Reconciliation' }).click()
  const recon = page.getByTestId('reconciliation')
  const reconRow = recon.getByTestId('recon-row').filter({ hasText: ref })
  await expect(reconRow).toContainText(`FNB-${ref}`)
  await expect(reconRow).toContainText('Bank fee deducted')
  await expect(recon.getByTestId('recon-totals')).toContainText('Variance')
  await expect(recon.getByRole('link', { name: 'Export payments CSV' })).toHaveAttribute('href', /basis=paid/)
})
