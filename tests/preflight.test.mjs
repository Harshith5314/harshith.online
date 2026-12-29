import test from 'node:test'
import assert from 'node:assert/strict'
import { preflight } from '../scripts/intake/preflight.mjs'

const token = '123456:fake-token-for-test-only-1234'
const owner = '123456'
const noWait = async () => {}
const ok = result => Response.json({ok: true, result})
test('preflight retries transport once without acknowledging updates', async () => {
  let calls = 0
  const needed = await preflight(token, owner, false, async (url, opts) => {
    calls++
    assert.equal(new URL(url).pathname.endsWith('/getUpdates'), true)
    assert.equal(Object.hasOwn(JSON.parse(opts.body), 'offset'), false)
    if (calls === 1) throw Error('transport failed')
    return ok([{update_id: 55}])
  }, noWait)
  assert.equal(needed, true)
  assert.equal(calls, 2)
})
test('preflight retries 5xx and reports empty queue', async () => {
  let calls = 0
  assert.equal(await preflight(token, owner, false, async () => ++calls === 1 ? new Response('', {status: 503}) : ok([]), noWait), false)
  assert.equal(calls, 2)
})
test('preflight does not retry authorization, poll conflicts or rate limits', async () => {
  for (const [status, code] of [[401, 'telegram-authorization-rejected'], [409, 'telegram-poll-conflict'], [429, 'telegram-rate-limited']]) {
    let calls = 0
    await assert.rejects(preflight(token, owner, false, async () => { calls++; return new Response('', {status}) }, noWait), {message: code})
    assert.equal(calls, 1)
  }
})
test('preflight network retry is bounded and recheck never polls', async () => {
  let calls = 0
  const fail = async () => { calls++; throw Error('secret URL is not echoed') }
  await assert.rejects(preflight(token, owner, false, fail, noWait), {message: 'telegram-network-unavailable'})
  assert.equal(calls, 2)
  assert.equal(await preflight(token, owner, true, fail, noWait), true)
  assert.equal(calls, 2)
})
