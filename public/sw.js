// Replace the old directory-capable worker and remove its offline cache.
// No fetch interception or caching in the individual-link release.
self.oninstall = (e) => e.waitUntil(self.skipWaiting())
self.onactivate = (e) => e.waitUntil((async () => {
  const prefix = 'hub:' + self.registration.scope
  for (const key of await caches.keys()) if (key.startsWith(prefix)) await caches.delete(key)
  await self.clients.claim()
  await self.registration.unregister()
})())
