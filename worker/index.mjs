// Telegram webhook, separate from the static public Pages site.
// D1 is a private bounded transient inbox, never part of the repository or public job pages.
const MAX_BYTES = 32768
const MAX_PENDING = 100
const json = (value, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
})
const validId = value => Number.isSafeInteger(value) && value >= 0
const secretEqual = (a, b) => {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
async function boundedJson(req) {
  if (!req.body || Number(req.headers.get('content-length') || 0) > MAX_BYTES) throw Error()
  const reader = req.body.getReader()
  let size = 0, output = ''
  const decoder = new TextDecoder()
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    size += chunk.value.length
    if (size > MAX_BYTES) { await reader.cancel(); throw Error() }
    output += decoder.decode(chunk.value, { stream: true })
  }
  return JSON.parse(output + decoder.decode())
}
function sanitizeMessage(m) {
  if (!m || !validId(m.message_id) || !validId(m.date)) return null
  const entities = e => Array.isArray(e) ? e.slice(0, 50).filter(x => x?.type === 'text_link' && typeof x.url === 'string').map(x => ({ type: 'text_link', url: x.url.slice(0, 2048) })) : []
  return {
    message_id: m.message_id, date: m.date,
    chat: { id: m.chat.id, type: 'private' },
    from: { id: m.from.id, is_bot: !!m.from.is_bot },
    ...(typeof m.text === 'string' ? { text: m.text.slice(0, 10000) } : {}),
    ...(typeof m.caption === 'string' ? { caption: m.caption.slice(0, 10000) } : {}),
    entities: entities(m.entities), caption_entities: entities(m.caption_entities),
  }
}
export function ownerUpdate(u, owner) {
  if (!u || !validId(u.update_id)) return null
  const isPrivate = m => m?.chat?.type === 'private' && String(m.chat.id) === owner && validId(m.from?.id)
  if (isPrivate(u.message) && String(u.message.from.id) === owner && !u.message.from.is_bot) {
    const message = sanitizeMessage(u.message)
    return message ? { update_id: u.update_id, message } : null
  }
  const c = u.callback_query
  if (c && String(c.from?.id) === owner && isPrivate(c.message) && c.message.from.is_bot &&
      typeof c.id === 'string' && c.id.length <= 128 && typeof c.data === 'string' && /^[aret]:[A-Za-z0-9_-]{43}$/.test(c.data)) {
    const message = sanitizeMessage(c.message)
    return message ? { update_id: u.update_id, callback_query: { id: c.id, from: { id: c.from.id }, message, data: c.data } } : null
  }
  return null
}
async function telegram(env, method, args, request) {
  const res = await request('https://api.telegram.org/bot' + env.TELEGRAM_BOT_TOKEN + '/' + method, {
    method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(args), signal: AbortSignal.timeout(8000),
  })
  if (!res.ok || !(await res.json()).ok) throw Error()
}
async function receipt(env, u, request) {
  const text = env.TEST_DISPATCH_ENABLED === 'true' && env.GITHUB_DISPATCH_TOKEN ? 'Received. Queued for test processing. If the test is rate-limited, the next workflow will pick it up.' : 'Received. Queued for the next scheduled run, or use Run workflow → Process now to test.'
  if (u.callback_query) {
    // Remove Telegram's button spinner; actual approval is still processed and reverified in Actions.
    await telegram(env, 'answerCallbackQuery', { callback_query_id: u.callback_query.id, text }, request)
  } else await telegram(env, 'sendMessage', { chat_id: env.TELEGRAM_OWNER_ID, text, link_preview_options: { is_disabled: true } }, request)
}
async function dispatchTest(env, now, request) {
  if (env.TEST_DISPATCH_ENABLED !== 'true' || !env.GITHUB_DISPATCH_TOKEN) return
  // One dispatch per 60 seconds; new arrivals inside that window stay queued.
  const claimed = await env.DB.prepare("INSERT INTO throttle(name,claimed) VALUES ('dispatch',?) ON CONFLICT(name) DO UPDATE SET claimed=excluded.claimed WHERE throttle.claimed <= excluded.claimed-60").bind(now).run()
  if (!claimed.meta.changes) return
  const res = await request('https://api.github.com/repos/Harshith5314/harshith.online/actions/workflows/job-intake.yml/dispatches', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { authorization: 'Bearer ' + env.GITHUB_DISPATCH_TOKEN, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'HarshithJobIntake' },
    body: JSON.stringify({ ref: 'main', inputs: { test_now: true } }),
  })
  if (!res.ok) throw Error()
}
export function createHandler(request = fetch, clock = Date.now) {
  return async (req, env, ctx) => {
    const path = new URL(req.url).pathname
    if (req.method !== 'POST') return json({ error: 'not-found' }, 404)
    if (path === '/telegram') {
      if (!secretEqual(req.headers.get('x-telegram-bot-api-secret-token'), env.TELEGRAM_WEBHOOK_SECRET)) return json({ error: 'unauthorized' }, 401)
      try {
        const u = ownerUpdate(await boundedJson(req), env.TELEGRAM_OWNER_ID)
        if (!u) return json({ ok: true })
        const now = Math.floor(clock() / 1000)
        const inserted = await env.DB.prepare('INSERT OR IGNORE INTO inbox(id,payload,received) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM inbox WHERE payload IS NOT NULL) < ?').bind(u.update_id, JSON.stringify(u), now, MAX_PENDING).run()
        if (!inserted.meta.changes) {
          const existing = await env.DB.prepare('SELECT id FROM inbox WHERE id=?').bind(u.update_id).first()
          return existing ? json({ ok: true }) : json({ error: 'queue-full' }, 503)
        }
        // Durability precedes acknowledgement; duplicate deliveries never duplicate the inbox row.
        ctx.waitUntil(Promise.allSettled([receipt(env, u, request), dispatchTest(env, now, request)]))
        return json({ ok: true })
      } catch { return json({ error: 'queue-unavailable' }, 503) }
    }
    if (path !== '/inbox/read' && path !== '/inbox/ack') return json({ error: 'not-found' }, 404)
    if (!env.JOB_QUEUE_SECRET || !secretEqual(req.headers.get('authorization'), 'Bearer ' + env.JOB_QUEUE_SECRET)) return json({ error: 'unauthorized' }, 401)
    try {
      const body = await boundedJson(req)
      if (path === '/inbox/read') {
        if (!Number.isInteger(body?.limit) || body.limit < 1 || body.limit > 20) return json({ error: 'invalid-limit' }, 400)
        const rows = await env.DB.prepare('SELECT payload FROM inbox WHERE payload IS NOT NULL ORDER BY id LIMIT ?').bind(body.limit).all()
        return json({ updates: rows.results.map(r => JSON.parse(r.payload)) })
      }
      const ids = body?.ids
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 20 || !ids.every(validId)) return json({ error: 'invalid-ids' }, 400)
      // Exact IDs, not offsets: an out-of-order delivery cannot be discarded accidentally.
      await env.DB.batch([...new Set(ids)].map(id => env.DB.prepare('UPDATE inbox SET payload=NULL WHERE id=?').bind(id)))
      return json({ ok: true })
    } catch { return json({ error: 'queue-unavailable' }, 503) }
  }
}
export default {
  fetch: createHandler(),
  async scheduled(event, env, ctx) {
    // Keep duplicate tombstones for 48h; remove any old private payload as well.
    const now = Math.floor(Date.now() / 1000)
    ctx.waitUntil(env.DB.prepare('DELETE FROM inbox WHERE received < ?').bind(now - 172800).run())
  },
}
