import { beforeAll, describe, expect, it } from 'vitest'
import { anonDb, loadAdminEnv, serviceDb } from './helpers'
import { createOrder, listProducts, uploadPaymentProof } from '@/lib/db/commerce'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import { tag } from '../e2e/helpers/db'

beforeAll(() => loadAdminEnv())

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

describe('account erasure (POPIA)', () => {
  it('removes the erased member\'s payment-proof files and keeps the order', async () => {
    const { eraseOwnAccount } = await import('@/lib/db/admin/accounts')
    const svc = serviceDb()
    const email = `erase-${tag()}@local.test`
    const password = 'Password123!'
    const created = await svc.auth.admin.createUser({ email, password, email_confirm: true })
    expect(created.error).toBeNull()
    const user = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } })
    expect((await user.auth.signInWithPassword({ email, password })).error).toBeNull()

    const kit = (await listProducts(anonDb())).find((p) => p.category === 'kit')!
    const order = await createOrder(user, [{ product_id: kit.id, size: kit.sizes![0], qty: 1 }], { name: 'Erase Me', email })
    await uploadPaymentProof(user, { orderId: order.orderId, file: new File([PNG], 'proof.png', { type: 'image/png' }) })
    const before = await svc.from('orders').select('proof_path').eq('id', order.orderId).single()
    const path = before.data!.proof_path as string
    expect(path).toBeTruthy()
    expect((await svc.storage.from('payment-proofs').download(path)).error).toBeNull()

    await eraseOwnAccount(user, password)

    expect((await svc.storage.from('payment-proofs').download(path)).error).toBeTruthy()
    const after = await svc.from('orders').select('id, proof_path, proof_uploaded_at').eq('id', order.orderId).single()
    expect(after.data).toMatchObject({ id: order.orderId, proof_path: null, proof_uploaded_at: null })
  })
})
