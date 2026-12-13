const prefix = 'natro-dashboard-'
const cacheName = prefix + '1.5.19'
const assets = ['/offline.html', '/manifest.json', '/natro.png', '/icon-180.png', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')))
    return
  }
  // Only public assets and content-hashed Next bundles belong in Cache Storage.
  const bundle = /^\/_next\/static\/(chunks|css|media)\/.+\.(js|css|woff2?)$/.test(url.pathname)
  if (!assets.includes(url.pathname) && !bundle) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    const hit = await cache.match(request)
    if (hit) return hit
    const response = await fetch(request)
    if (response.ok && !response.redirected) {
      try { await cache.put(request, response.clone()) } catch { /* Storage may be full. */ }
    }
    return response
  })())
})
