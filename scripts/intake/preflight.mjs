// Zero-dependency poll: empty scheduled runs skip installing project packages.
import { appendFileSync } from 'node:fs'
try {
  const token = process.env.TELEGRAM_BOT_TOKEN || '',
    owner = process.env.TELEGRAM_OWNER_ID || ''
  if (
    !/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token) ||
    !/^\d{1,20}$/.test(owner) ||
    !process.env.GITHUB_OUTPUT
  )
    throw Error()
  let needed = process.env.JOB_BOT_RECHECK === 'true'
  if (!needed) {
    const r = await fetch('https://api.telegram.org/bot' + token + '/getUpdates', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ limit: 1, timeout: 0, allowed_updates: ['message', 'callback_query'] }),
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    })
    const data = await r.json()
    if (!r.ok || !data.ok || !Array.isArray(data.result)) throw Error()
    needed = data.result.length > 0
  }
  appendFileSync(process.env.GITHUB_OUTPUT, 'needed=' + needed + '\n')
  console.log(needed ? 'Intake work is pending.' : 'No pending updates.')
} catch {
  console.error('Telegram intake preflight failed. Check bot configuration and connectivity.')
  process.exitCode = 1
}
