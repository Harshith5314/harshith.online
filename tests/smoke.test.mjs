import { test } from 'node:test'
import assert from 'node:assert/strict'
import { smoke } from '../scripts/intake/smoke.mjs'
const token = '123456:abcdefghijklmnopqrstuv'
test('connection-only smoke sends a private confirmation without acknowledging updates', async () => {
  const calls = []
  await smoke(token, '42', async (url, options) => {
    const method = url.split('/').at(-1)
    calls.push([method, JSON.parse(options.body)])
    const result = method === 'getMe' ? { is_bot: true } : method === 'getChat' ? { id: 42, type: 'private' } : {}
    return { ok: true, json: async () => ({ ok: true, result }) }
  })
  assert.deepEqual(calls.map(c => c[0]), ['getMe','getChat','sendMessage'])
  assert.equal(calls[2][1].chat_id,'42')
})
test('connection-only smoke fails on owner mismatch before sending', async () => {
  const calls = []
  await assert.rejects(smoke(token,'42', async url => {
    const method = url.split('/').at(-1); calls.push(method)
    return { ok: true, json: async () => ({ ok: true, result: method === 'getMe' ? { is_bot: true } : { id: 99, type: 'private' } }) }
  }), /Owner chat mismatch/)
  assert.deepEqual(calls,['getMe','getChat'])
})
