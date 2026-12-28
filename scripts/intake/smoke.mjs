// Explicit manual connection check: no job reads, updates, commits or builds.
import { pathToFileURL } from 'node:url'
export async function smoke(token, owner, request = fetch) {
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token) || !/^\d{1,20}$/.test(owner))
    throw Error('Invalid configuration')
  const call = async (method, args = {}) => {
    const res = await request('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(args), redirect: 'error', signal: AbortSignal.timeout(20000),
    })
    const data = await res.json()
    if (!res.ok || !data.ok) throw Error('Telegram rejected connection')
    return data.result
  }
  if (!(await call('getMe'))?.is_bot) throw Error('Not a bot')
  const chat = await call('getChat', { chat_id: owner })
  if (chat?.type !== 'private' || String(chat.id) !== owner) throw Error('Owner chat mismatch')
  await call('sendMessage', {
    chat_id: owner,
    text: 'Harshith Jobs: Telegram connection test passed. No job was published. Share a public job link to begin intake.',
    link_preview_options: { is_disabled: true },
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  smoke(process.env.TELEGRAM_BOT_TOKEN || '', process.env.TELEGRAM_OWNER_ID || '')
    .then(() => console.log('Telegram owner connection and private message delivery verified.'))
    .catch(() => { console.error('Telegram connection test failed. Check the bot token, owner ID and private chat.'); process.exitCode = 1 })
}
