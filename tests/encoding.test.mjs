import test from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync, deflateSync, brotliCompressSync } from 'node:zlib'
import { decodeBody } from '../scripts/intake/network.ts'
const html = '<html><p>Public job description</p></html>'
test('supported HTTP content encodings preserve UTF-8 HTML or robots content', () => {
  const source = Buffer.from(html)
  for (const [encoder, method] of [[gzipSync, 'gzip'], [deflateSync, 'deflate'], [brotliCompressSync, 'br']]) {
    assert.equal(decodeBody(encoder(source), method, 1000), html)
  }
  assert.equal(decodeBody(source, 'identity', 1000), html)
  assert.equal(decodeBody(source, '', 1000), html)
})
test('compressed content bounds apply to both transferred and expanded bytes', () => {
  const source = Buffer.alloc(10000, 'x')
  const small = gzipSync(source)
  assert.ok(small.length < 200)
  assert.throws(() => decodeBody(small, 'gzip', 200), {code: 'response-too-large'})
  assert.throws(() => decodeBody(source, 'identity', 200), {code: 'response-too-large'})
})
test('unsupported or malformed compression fails closed', () => {
  const source = Buffer.from(html)
  assert.throws(() => decodeBody(source, 'gzip', 1000), {code: 'invalid-content-encoding'})
  assert.throws(() => decodeBody(source, 'gzip, br', 1000), {code: 'unsupported-encoding'})
})
