import { test, expect } from '@playwright/test'

test('GET /api/health is up, uncached and leaks nothing', async ({ request }) => {
  const res = await request.get('/api/health')
  expect(res.status()).toBe(200)
  expect(res.headers()['cache-control']).toBe('no-store')
  const body = await res.json()
  expect(body).toMatchObject({ status: 'ok', db: 'ok' })
  expect(Object.keys(body).sort()).toEqual(['db', 'ms', 'status'])
})
