const nameKey = 'hub:' + self.registration.scope
const current = nameKey + 'VERSION_TOKEN'
const offline = new URL('offline/', self.registration.scope).href
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(current)
      .then((c) => c.add(new Request(offline, { cache: 'reload' })))
      .then(() => self.skipWaiting()),
  )
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith(nameKey) && k !== current).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  )
self.onfetch = (e) => {
  const r = e.request
  if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return
  if (r.mode === 'navigate' && !r.url.includes('/files/'))
    e.respondWith(fetch(r, { cache: 'no-store' }).catch(() => caches.match(offline)))
  else if (r.url.startsWith(self.registration.scope + '_astro/'))
    e.respondWith(
      caches.open(current).then(async (c) => {
        const hit = await c.match(r)
        if (hit) return hit
        const res = await fetch(r)
        if (res.ok) await c.put(r, res.clone())
        return res
      }),
    )
}
