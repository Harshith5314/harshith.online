import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { isIP } from 'node:net'
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib'

export class Hold extends Error {
  readonly code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}
export class Closed extends Hold {
  constructor() {
    super('official-posting-closed')
  }
}
export interface Page {
  url: string
  status: number
  body: string
  contentType: string
}
export type Reader = (url: string) => Promise<Page>

export function publicV4(ip: string) {
  if (isIP(ip) !== 4) return false
  const [a, b, c] = ip.split('.').map(Number)
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  )
}
export function safeUrl(value: string) {
  if (value.length > 1600 || /[\\\u0000-\u0020\u007f]/.test(value)) throw new Hold('unsafe-url')
  let u: URL
  try {
    u = new URL(value)
  } catch {
    throw new Hold('invalid-url')
  }
  const host = u.hostname.toLowerCase()
  if (
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.port ||
    isIP(host.replace(/^\[|\]$/g, '')) ||
    !host.includes('.') ||
    host.endsWith('.') ||
    /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|onion)$/.test(host) ||
    /%2f|%5c|%25/i.test(u.pathname)
  )
    throw new Hold('unsafe-url')
  for (const k of [...u.searchParams.keys()]) {
    if (/^(?:utm_.*|source|ref|referrer|fbclid|gclid|trk|trackingId)$/i.test(k)) u.searchParams.delete(k)
    else if (
      /^(?:access[_-]?token|token|auth|authorization|api[_-]?key|secret|password|session(?:id)?|signature|email|phone|code)$/i.test(
        k,
      )
    )
      throw new Hold('private-or-sensitive-url')
  }
  u.hash = ''
  return u
}

// Both wire bytes and decompressed bytes are bounded. Never execute remote content.
export function decodeBody(bytes: Buffer, encoding: string, limit: number): string {
  if (bytes.length > limit) throw new Hold('response-too-large')
  const method = encoding.trim().toLowerCase()
  if (!method || method === 'identity') return bytes.toString('utf8')
  const decode = method === 'gzip' ? gunzipSync : method === 'deflate' ? inflateSync : method === 'br' ? brotliDecompressSync : undefined
  if (!decode) throw new Hold('unsupported-encoding')
  try {
    const result = decode(bytes, { maxOutputLength: limit })
    if (result.length > limit) throw new Hold('response-too-large')
    return result.toString('utf8')
  } catch (e) {
    if (e instanceof Hold) throw e
    if ((e as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE') throw new Hold('response-too-large')
    throw new Hold('invalid-content-encoding')
  }
}

const agent = 'HarshithJobsBot/1.0 (public-job-verification)'
const nap = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
async function raw(u: URL, limit: number): Promise<Page & { location?: string }> {
  const addresses = await Promise.race([
    lookup(u.hostname, { family: 4, all: true }),
    nap(8000).then(() => {
      throw new Hold('dns-timeout')
    }),
  ]).catch(() => {
    throw new Hold('dns-unavailable')
  })
  if (!addresses.length || addresses.some((x) => !publicV4(x.address))) throw new Hold('non-public-dns')
  const address = addresses[0].address
  return new Promise((resolve, reject) => {
    const req = request(
      u,
      {
        method: 'GET',
        family: 4,
        agent: false,
        servername: u.hostname,
        lookup: (_host, _options, cb) => cb(null, address, 4),
        headers: {
          'User-Agent': agent,
          Accept: 'text/html,application/json,text/plain;q=0.9',
          'Accept-Encoding': 'gzip, deflate, br, identity',
        },
      },
      (res) => {
        let size = 0
        const chunks: Buffer[] = []
        res.on('data', (part: Buffer) => {
          size += part.length
          if (size > limit) {
            res.destroy()
            reject(new Hold('response-too-large'))
            return
          }
          chunks.push(part)
        })
        res.on('error', () => reject(new Hold('response-failed')))
        res.on('end', () => {
          try {
            resolve({
              url: u.href,
              status: res.statusCode || 0,
              body: decodeBody(Buffer.concat(chunks), String(res.headers['content-encoding'] || ''), limit),
              contentType: String(res.headers['content-type'] || ''),
              location: res.headers.location,
            })
          } catch (e) {
            reject(e)
          }
        })
      },
    )
    const timer = setTimeout(() => req.destroy(new Error('timeout')), 12000)
    req.on('close', () => clearTimeout(timer))
    req.on('error', () => reject(new Hold('network-or-tls-failed')))
    req.end()
  })
}

// Conservative robots.txt handling: most-specific matching agent and longest path.
export function robotsAllows(text: string, path: string) {
  const groups: { agents: string[]; rules: { allow: boolean; pattern: string }[] }[] = []
  let group: (typeof groups)[number] | undefined
  for (const row of text.split(/\r?\n/)) {
    const line = row.replace(/#.*$/, '').trim()
    if (!line) continue
    const i = line.indexOf(':')
    if (i < 0) continue
    const key = line.slice(0, i).trim().toLowerCase(),
      val = line.slice(i + 1).trim()
    if (key === 'user-agent') {
      if (!group || group.rules.length) {
        group = { agents: [], rules: [] }
        groups.push(group)
      }
      group.agents.push(val.toLowerCase())
    } else if (group && (key === 'allow' || key === 'disallow') && val)
      group.rules.push({ allow: key === 'allow', pattern: val })
  }
  const specific = groups.filter((g) =>
    g.agents.some((x) => x !== '*' && x && 'harshithjobsbot'.includes(x)),
  )
  const applicable = specific.length ? specific : groups.filter((g) => g.agents.includes('*'))
  const rules = applicable
    .flatMap((x) => x.rules)
    .filter(({ pattern }) => {
      const anchored = pattern.endsWith('$')
      const body = anchored ? pattern.slice(0, -1) : pattern
      const re = body
        .split('*')
        .map((s) => s.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&'))
        .join('.*')
      return new RegExp('^' + re + (anchored ? '$' : '')).test(path)
    })
    .sort((a, b) => b.pattern.length - a.pattern.length || Number(b.allow) - Number(a.allow))
  return rules[0]?.allow ?? true
}
// Same-origin robots redirects and one retry for transient server/network failure.
export async function readRobots(origin: string, fetchRaw = raw, pause = nap): Promise<string> {
  let u = new URL('/robots.txt', origin)
  let retried = false
  for (let i = 0; i < 5; i++) {
    let r: Awaited<ReturnType<typeof raw>>
    try {
      r = await fetchRaw(u, 128000)
    } catch (e) {
      if (
        retried ||
        !(e instanceof Hold) ||
        !['network-or-tls-failed', 'dns-unavailable', 'response-failed'].includes(e.code)
      )
        throw e
      retried = true
      await pause(1000)
      continue
    }
    if (r.status === 404 || r.status === 410) return ''
    if ([301, 302, 303, 307, 308].includes(r.status) && r.location) {
      const next = safeUrl(new URL(r.location, u).href)
      if (next.origin !== origin) throw new Hold('robots-unavailable')
      u = next
      continue
    }
    if ([500, 502, 503, 504].includes(r.status) && !retried) {
      retried = true
      await pause(1000)
      continue
    }
    if (
      r.status === 200 &&
      /^(?:text\/plain)(?:;|$)/i.test(r.contentType) &&
      !/<html|captcha|access denied|<!doctype/i.test(r.body.slice(0, 400))
    )
      return r.body
    throw new Hold('robots-unavailable')
  }
  throw new Hold('robots-unavailable')
}
export function createReader(): Reader {
  const robots = new Map<string, string>()
  let count = 0
  async function read(value: string): Promise<Page> {
    let u = safeUrl(value)
    for (let i = 0; i <= 4; i++) {
      if (++count > 150) throw new Hold('request-budget-exceeded')
      if (!robots.has(u.origin)) {
        robots.set(u.origin, await readRobots(u.origin))
      }
      if (!robotsAllows(robots.get(u.origin)!, u.pathname + u.search))
        throw new Hold('robots-disallowed')
      await nap(300)
      const r = await raw(u, 1500000)
      if ([301, 302, 303, 307, 308].includes(r.status) && r.location) {
        u = safeUrl(new URL(r.location, u).href)
        continue
      }
      if (r.status === 404 || r.status === 410) return r
      if (r.status !== 200) throw new Hold('source-unavailable')
      if (
        !/text\/html|application\/(?:ld\+)?json|text\/plain|application\/xhtml\+xml/i.test(r.contentType)
      )
        throw new Hold('unsupported-content')
      return r
    }
    throw new Hold('too-many-redirects')
  }
  return read
}
