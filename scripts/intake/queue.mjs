// Optional private webhook inbox. If not configured, use the existing polling bot.
export function makeQueueClient(base, secret, request = fetch) {
  if (!base && !secret) return null
  let url
  try { url = new URL(base) } catch { throw Error('invalid-queue-configuration') }
  // Owner-configured Workers hostname only; do not forward credentials via redirects.
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.workers.dev') || url.username ||
      url.password || url.pathname !== '/' || url.port || url.search || url.hash ||
      !/^[A-Za-z0-9_-]{43,128}$/.test(secret)) throw Error('invalid-queue-configuration')
  return async (path, data) => {
    try {
      const res = await request(new URL(path, url), {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { authorization: 'Bearer ' + secret, 'content-type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!res.ok) throw Error()
      return await res.json()
    } catch { throw Error('queue-unavailable') }
  }
}
export function queueTelegram(telegram, base, secret) {
  const call = makeQueueClient(base, secret)
  if (!call) return telegram
  return {
    ...telegram,
    async updates(offset, limit = 20) {
      if (offset !== undefined) throw Error('queue-offset-not-supported')
      const result = await call('/inbox/read', { limit })
      if (!Array.isArray(result.updates) || result.updates.length > limit) throw Error('queue-invalid-response')
      return result.updates
    },
    async acknowledge(ids) {
      const result = await call('/inbox/ack', { ids })
      if (result.ok !== true) throw Error('queue-invalid-response')
    },
  }
}
