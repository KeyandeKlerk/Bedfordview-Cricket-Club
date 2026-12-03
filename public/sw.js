/* Offline app shell for the scorer (components/scorer/useOfflineShell.ts registers it in production builds).
 *
 * - The scorer page (/admin/matches/<id>/score) is network-first: every page load online refreshes the cached copy,
 *   and with no connection the last copy is served, so a scorer can reopen the page mid-match. The page then
 *   restores the latest synced state from its local snapshot (lib/offline/snapshot.ts) and the unsynced balls from
 *   the offline queue.
 * - Build assets (/_next/static, content-hashed) are cache-first.
 * - Everything else goes straight to the network: no other page or API response is cached.
 * The cached page belongs to the signed-in user; signing out posts { type: 'clear' } to drop it.
 */
const PAGES = 'scorer-pages-v1'
const ASSETS = 'scorer-assets-v1'
const MAX_ASSETS = 600
const SCORER_PATH = /^\/admin\/matches\/[^/]+\/score\/?$/

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== PAGES && key !== ASSETS) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

function pageKey(url) {
  const u = new URL(url)
  return u.origin + u.pathname.replace(/\/$/, '')
}

function cacheable(res) {
  return res.ok && !res.redirected && res.type === 'basic'
}

async function storePage(key, res) {
  if (!cacheable(res)) return
  await (await caches.open(PAGES)).put(key, res)
}

async function scorerPage(request) {
  const key = pageKey(request.url)
  try {
    const res = await fetch(request)
    await storePage(key, res.clone()).catch(() => undefined)
    return res
  } catch {
    const hit = await (await caches.open(PAGES)).match(key)
    if (!hit) return Response.error()
    // Marks the page as the offline copy (lib/offline/snapshot.ts servedFromOfflineShell): it then starts from the
    // device's snapshot of the latest synced state instead of the state it was rendered with. React leaves extra
    // nodes in <head> alone when hydrating.
    const path = new URL(request.url).pathname.replace(/[^\w/-]/g, '').replace(/\/$/, '')
    const html = (await hit.text()).replace('<head>', `<head><meta name="offline-shell" content="${path}">`)
    const headers = new Headers(hit.headers)
    headers.delete('content-length')
    return new Response(html, { status: hit.status, statusText: hit.statusText, headers })
  }
}

async function trimAssets(cache) {
  const keys = await cache.keys()
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await cache.delete(old)
}

async function asset(request) {
  const cache = await caches.open(ASSETS)
  const hit = await cache.match(request, { ignoreVary: true })
  if (hit) return hit
  const res = await fetch(request)
  if (cacheable(res)) {
    await cache.put(request, res.clone()).catch(() => undefined)
    void trimAssets(cache)
  }
  return res
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && SCORER_PATH.test(url.pathname)) {
    event.respondWith(scorerPage(request))
  } else if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(asset(request))
  }
})

self.addEventListener('message', (event) => {
  const data = event.data || {}
  if (data.type === 'clear') {
    event.waitUntil(caches.delete(PAGES))
  } else if (data.type === 'cache-page' && typeof data.url === 'string') {
    // The page that registered the worker was loaded before the worker controlled it: store a fresh copy now, and
    // the build assets it has already loaded.
    const url = new URL(data.url, self.location.origin)
    if (url.origin !== self.location.origin || !SCORER_PATH.test(url.pathname)) return
    const assets = (Array.isArray(data.assets) ? data.assets : [])
      .map((a) => { try { return new URL(a, self.location.origin) } catch { return null } })
      .filter((a) => a && a.origin === self.location.origin && a.pathname.startsWith('/_next/static/'))
    event.waitUntil((async () => {
      try {
        await storePage(pageKey(url.href), await fetch(url.href, { credentials: 'same-origin', cache: 'no-store' }))
      } catch { /* offline: keep the copy we have */ }
      const cache = await caches.open(ASSETS)
      for (const a of assets) {
        if (await cache.match(a.href, { ignoreVary: true })) continue
        try {
          const res = await fetch(a.href)
          if (cacheable(res)) await cache.put(a.href, res)
        } catch { /* offline */ }
      }
      await trimAssets(cache)
      event.source?.postMessage({ type: 'page-cached', url: url.href })
    })())
  }
})
