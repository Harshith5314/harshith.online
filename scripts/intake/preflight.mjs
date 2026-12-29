// Zero-dependency poll: empty scheduled runs skip installing project packages.
// Only retry unacknowledged reads after transient transport/server failures.
import { appendFileSync } from 'node:fs'
import { makeQueueClient } from './queue.mjs'
import { pathToFileURL } from 'node:url'

export async function preflight(token, owner, recheck, request = fetch, pause = (ms) => new Promise(resolve => setTimeout(resolve, ms))) {
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token) || !/^\d{1,20}$/.test(owner)) {
    throw Error('invalid-bot-configuration')
  }
  if (recheck) return true
  for (let attempt = 0; attempt < 2; attempt++) {
    let reply
    try {
      reply = await request('https://api.telegram.org/bot' + token + '/getUpdates', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ limit: 1, timeout: 0, allowed_updates: ['message', 'callback_query'] }),
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      })
    } catch {
      if (attempt === 0) { await pause(1500); continue }
      throw Error('telegram-network-unavailable')
    }
    if (reply.status >= 500 && reply.status <= 599) {
      if (attempt === 0) { await pause(1500); continue }
      throw Error('telegram-server-unavailable')
    }
    if (!reply.ok) {
      if (reply.status === 401 || reply.status === 403) throw Error('telegram-authorization-rejected')
      if (reply.status === 409) throw Error('telegram-poll-conflict')
      if (reply.status === 429) throw Error('telegram-rate-limited')
      throw Error('telegram-api-rejected-request')
    }
    let data
    try { data = await reply.json() } catch { throw Error('telegram-invalid-response') }
    if (!data?.ok || !Array.isArray(data.result)) throw Error('telegram-invalid-response')
    return data.result.length > 0
  }
  throw Error('telegram-network-unavailable')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.env.GITHUB_OUTPUT) throw Error('missing-workflow-output')
    const queue = makeQueueClient(process.env.JOB_QUEUE_URL || '', process.env.JOB_QUEUE_SECRET || '')
    const needed = queue ? (process.env.JOB_BOT_RECHECK === 'true' || (await queue('/inbox/read', { limit: 1 })).updates.length > 0) : await preflight(process.env.TELEGRAM_BOT_TOKEN || '', process.env.TELEGRAM_OWNER_ID || '', process.env.JOB_BOT_RECHECK === 'true')
    appendFileSync(process.env.GITHUB_OUTPUT, 'needed=' + needed + '\n')
    console.log(needed ? 'Intake work is pending.' : 'No pending updates.')
  } catch (e) {
    // Only allow known diagnostic codes. Never log the URL, exception text or Telegram response.
    const code = ['invalid-bot-configuration','missing-workflow-output','telegram-network-unavailable','telegram-server-unavailable','telegram-authorization-rejected','telegram-poll-conflict','telegram-rate-limited','telegram-api-rejected-request','telegram-invalid-response','invalid-queue-configuration','queue-unavailable'].includes(e?.message) ? e.message : 'unexpected-error'
    console.error('Telegram intake preflight failed: ' + code)
    process.exitCode = 1
  }
}
