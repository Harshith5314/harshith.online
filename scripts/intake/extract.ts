import { parse, parseFragment, type DefaultTreeAdapterTypes as DOM } from 'parse5'
import { createHash } from 'node:crypto'
import { Hold, Closed, safeUrl, type Page, type Reader } from './network.ts'
import { jobSchema, validate, type Employers, type Job } from '../../src/lib/schema.ts'
import { day, state } from '../../src/lib/time.ts'

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v])
const clean = (v: unknown, max = 160) =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : ''
const unique = (v: string[], max = 10) => [...new Set(v.filter(Boolean))].slice(0, max)
const norm = (v: unknown) =>
  clean(v, 500)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const slug = (v: string) => norm(v).replace(/ +/g, '-').slice(0, 55).replace(/-$/, '')
const types = (v: unknown) => arr(v).map((x) => clean(x).split('/').pop())
const typeIs = (v: unknown, t: string) => types(obj(v)['@type']).includes(t)
const supported = /^(?:jobs(?:\.eu)?\.lever\.co|(?:job-boards|boards)\.greenhouse\.io)$/
const knownBad =
  /(?:^|\.)(?:bit\.ly|t\.co|tinyurl\.com|lnkd\.in|is\.gd|shorturl\.at|linkedin\.com|indeed\.com|naukri\.com|glassdoor\.com|kashiiupdatez\.online|whatsapp\.com|t\.me|telegram\.me|google\.com)$/i
const sensitivePath =
  /(?:^|\/)(?:login|signin|sign-in|auth|oauth|reset|password|account|logout|unsubscribe|session)(?:\/|$)/i
const permittedQuery =
  /^(?:jobid|job_id|job|gh_jid|id|reqid|requisitionid|postingid|posting_id|lang|locale)$/i
export function officialUrl(value: string) {
  const u = safeUrl(value)
  if (knownBad.test(u.hostname) || sensitivePath.test(u.pathname))
    throw new Hold('not-an-employer-application')
  for (const k of [...u.searchParams.keys()]) {
    if (/^(?:utm_.*|source|ref|referrer|fbclid|gclid|trk|trackingId)$/i.test(k)) u.searchParams.delete(k)
    else if (!permittedQuery.test(k) || !/^[-\w.]{1,120}$/.test(u.searchParams.get(k) || ''))
      throw new Hold('unapproved-url-parameter')
  }
  u.searchParams.sort()
  return u
}
export function validPrefix(value: string) {
  const u = officialUrl(value)
  if (u.search || value.includes('#') || !u.pathname.endsWith('/'))
    throw new Hold('invalid-employer-prefix')
  if (/^(?:jobs(?:\.eu)?\.lever\.co)$/.test(u.hostname) && !/^\/[a-z0-9_-]+\/$/i.test(u.pathname))
    throw new Hold('tenant-prefix-required')
  if (
    /^(?:job-boards|boards)\.greenhouse\.io$/.test(u.hostname) &&
    !/^\/[a-z0-9_-]+\/jobs\/$/i.test(u.pathname)
  )
    throw new Hold('tenant-prefix-required')
  if (/\.myworkdayjobs\.com$/.test(u.hostname) && !/^\/[^/]+\/job\/$/.test(u.pathname))
    throw new Hold('tenant-prefix-required')
  if (
    /(?:^|\.)(?:myworkdayjobs\.com|smartrecruiters\.com|ashbyhq\.com|workable\.com|icims\.com|bamboohr\.com|successfactors\.com)$/i.test(
      u.hostname,
    ) &&
    u.pathname === '/'
  )
    throw new Hold('tenant-prefix-required')
  return u.href
}
export function belongs(value: string, prefix: string) {
  try {
    const u = officialUrl(value),
      p = new URL(validPrefix(prefix))
    return u.origin === p.origin && u.pathname.startsWith(p.pathname) && u.pathname !== p.pathname
  } catch {
    return false
  }
}
export function employerFor(value: string, owners: Employers) {
  const matches = Object.entries(owners).filter(([, o]) => belongs(value, o.prefix))
  if (matches.length !== 1) return undefined
  const [id, owner] = matches[0]
  return { id, ...owner }
}
export function validateRegistry(owners: Employers) {
  if (!owners || typeof owners !== 'object' || Array.isArray(owners)) throw new Hold('invalid-registry')
  const entries = Object.entries(owners)
  for (const [id, o] of entries) {
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
      id.length > 60 ||
      ['constructor', 'prototype', '__proto__'].includes(id) ||
      !o ||
      clean(o.company, 100) !== o.company ||
      !o.company ||
      validPrefix(o.prefix) !== o.prefix
    )
      throw new Hold('invalid-registry')
  }
  for (let i = 0; i < entries.length; i++)
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i][1].prefix,
        b = entries[j][1].prefix
      if (a.startsWith(b) || b.startsWith(a)) throw new Hold('overlapping-employer-prefix')
    }
}

function* walk(root: DOM.Node): Generator<DOM.Node> {
  yield root
  if ('childNodes' in root) for (const n of root.childNodes) yield* walk(n)
}
const attr = (n: DOM.Node, key: string) =>
  'attrs' in n ? n.attrs.find((a) => a.name === key)?.value || '' : ''
function hidden(n: DOM.Node) {
  return (
    ['script', 'style', 'noscript', 'template', 'head', 'svg'].includes(n.nodeName) ||
    ('attrs' in n &&
      (n.attrs.some((a) => a.name === 'hidden') ||
        attr(n, 'aria-hidden') === 'true' ||
        /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(attr(n, 'style'))))
  )
}
function* visibleWalk(root: DOM.Node): Generator<DOM.Node> {
  if (hidden(root)) return
  yield root
  if ('childNodes' in root) for (const child of root.childNodes) yield* visibleWalk(child)
}
function visible(n: DOM.Node): string {
  if (n.nodeName === '#text') return 'value' in n ? n.value : ''
  if (hidden(n)) return ''
  if (!('childNodes' in n)) return ''
  const parts = n.childNodes.map(visible).join('')
  return [
    'p',
    'div',
    'li',
    'br',
    'section',
    'h1',
    'h2',
    'h3',
    'tr',
    'dd',
    'dt',
    'article',
    'main',
  ].includes(n.nodeName)
    ? '\n' + parts + '\n'
    : parts
}
function textOf(html: string) {
  const decoded = visible(parseFragment(html.slice(0, 200000)))
  const plain = /<\/?(?:p|div|li|ul|br|h[1-6])(?:\s|>)/i.test(decoded)
    ? visible(parseFragment(decoded))
    : decoded
  return plain
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}
function collectLd(value: unknown, found: Obj[], depth = 0) {
  if (depth > 12) return
  for (const v of arr(value)) {
    const o = obj(v)
    if (typeIs(o, 'JobPosting')) found.push(o)
    if (o['@graph']) collectLd(o['@graph'], found, depth + 1)
    if (o.mainEntity) collectLd(o.mainEntity, found, depth + 1)
  }
}
// Interpret schema.org microdata without executing scripts or trusting arbitrary data attributes.
const scope = (n: DOM.Node) => 'attrs' in n && n.attrs.some((a) => a.name === 'itemscope')
const schemaType = (n: DOM.Node) =>
  attr(n, 'itemtype')
    .split(/\s+/)
    .find((x) => /^https?:\/\/schema\.org\/[A-Za-z]+$/.test(x))
    ?.split('/')
    .pop()
function microdata(n: DOM.Node, base: string, depth = 0): Obj {
  if (depth > 8) return {}
  const data: Obj = { '@type': schemaType(n) }
  function visit(child: DOM.Node) {
    if (hidden(child)) return
    const keys = attr(child, 'itemprop')
      .split(/\s+/)
      .filter((k) => /^[A-Za-z][A-Za-z0-9]*$/.test(k) && !['constructor', 'prototype'].includes(k))
    const nested = scope(child)
    let value: unknown = nested
      ? microdata(child, base, depth + 1)
      : attr(child, 'content') ||
        attr(child, 'datetime') ||
        attr(child, 'value') ||
        visible(child).trim()
    if (!nested && ['a', 'link'].includes(child.nodeName) && attr(child, 'href')) {
      try {
        value = new URL(attr(child, 'href'), base).href
      } catch {
        return
      }
    }
    for (const k of keys) {
      if (Object.hasOwn(data, k)) data[k] = [...arr(data[k]), value]
      else data[k] = value
    }
    if (!nested && 'childNodes' in child) for (const c of child.childNodes) visit(c)
  }
  if ('childNodes' in n) for (const c of n.childNodes) visit(c)
  return data
}
export interface Link {
  url: string
  label: string
  applies: boolean
}
export function parsePage(p: Page) {
  const tree = parse(p.body),
    ld: Obj[] = [],
    micro: Obj[] = [],
    links: Link[] = [],
    headings: string[] = []
  let applyForm = false
  for (const n of walk(tree)) {
    if (n.nodeName === 'script' && attr(n, 'type').toLowerCase().includes('application/ld+json')) {
      const value =
        'childNodes' in n ? n.childNodes.map((x) => ('value' in x ? x.value : '')).join('') : ''
      try {
        collectLd(JSON.parse(value), ld)
      } catch {}
    }
  }
  for (const n of visibleWalk(tree)) {
    if (scope(n) && schemaType(n) === 'JobPosting') micro.push(microdata(n, p.url))
    const target =
      n.nodeName === 'a' ? attr(n, 'href') : n.nodeName === 'button' ? attr(n, 'data-href') : ''
    if (target) {
      try {
        const url = safeUrl(new URL(target, p.url).href).href
        const label = clean(visible(n) || attr(n, 'aria-label') || attr(n, 'title'), 100)
        const applies =
          /\b(?:apply(?:\s+(?:now|here|for|online))?|application(?:\s+form)?|register(?:\s+now)?|join(?:\s+us)?\s+(?:now|here)|submit\s+(?:your\s+)?application)\b/i.test(
            label,
          ) || /\/apply(?:\/|$)/i.test(new URL(url).pathname)
        links.push({ url, label, applies })
      } catch {}
    }
    if (n.nodeName === 'h1') headings.push(clean(visible(n), 180))
    if (n.nodeName === 'form') {
      const fields = [...visibleWalk(n)]
      if (
        fields.some((x) => x.nodeName === 'input' && /^(?:email|file|tel)$/.test(attr(x, 'type'))) &&
        fields.some((x) => /\b(?:apply|submit application|resume|cv)\b/i.test(clean(visible(x), 120)))
      )
        applyForm = true
    }
  }
  const text = visible(tree)
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .slice(0, 200000)
  const pageTitle = [...walk(tree)]
    .filter((n) => n.nodeName === 'title')
    .map((n) =>
      'childNodes' in n ? n.childNodes.map((x) => ('value' in x ? x.value : '')).join('') : '',
    )
    .join(' ')
  const title = pageTitle + ' ' + headings.join(' ')
  const challenge =
    /\b(?:verify (?:you are|you're) (?:a )?human|checking your browser|security check|access denied|captcha|just a moment|enable javascript and cookies)\b/i.test(
      title + ' ' + text.slice(0, 1500),
    )
  const closed =
    /\b(?:this (?:job|position|posting|opportunity) (?:is|has been) (?:closed|expired|filled|removed|no longer available)|(?:job|position|posting) no longer available|no longer accepting applications|applications (?:are|have) closed)\b/i.test(
      title + ' ' + text.slice(0, 12000),
    )
  return { ld: ld.length ? ld : micro, links, headings, pageTitle, text, challenge, closed, applyForm }
}
const lines = (s: string) =>
  s
    .split(/\n+/)
    .map((x) => x.trim())
    .filter(Boolean)
function label(s: string, re: RegExp) {
  for (const row of lines(s)) {
    const m = row.match(re)
    if (m?.[1]) return m[1].trim().slice(0, 380)
  }
  return ''
}
const split = (v: string) =>
  unique(
    v
      .split(/[,;|•\n]+/)
      .map((s) => clean(s, 70))
      .filter((s) => s.length <= 70),
    12,
  )
const eq = (a: unknown, b: unknown) => norm(a) === norm(b)
function dateValue(v: unknown): string | null {
  const s = clean(v, 90)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(s + 'T00:00:00Z')
    return !isNaN(+d) && d.toISOString().slice(0, 10) === s ? s : null
  }
  if (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(s) &&
    !isNaN(Date.parse(s))
  )
    return s
  const m = s.match(
    /^(?:(\d{1,2})[ -]([A-Za-z]+)[ ,.-]+(\d{4})|([A-Za-z]+)[ ]+(\d{1,2})(?:st|nd|rd|th)?[, ]+(\d{4}))(?:\s*(?:\(IST\)|IST))?$/i,
  )
  if (m) {
    const names = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
    const month = names.indexOf((m[2] || m[4]).slice(0, 3).toLowerCase()) + 1
    if (month)
      return dateValue(
        (m[3] || m[6]) +
          '-' +
          String(month).padStart(2, '0') +
          '-' +
          String(m[1] || m[5]).padStart(2, '0'),
      )
  }
  return null
}
function explicitDates(text: string) {
  const values = lines(text).map((row) =>
    row.match(/^(?:application deadline|apply by|last date(?: to apply)?|closing date|applications close(?: on)?|deadline)\s*[:–-]\s*(.+)$/i)?.[1]?.trim()
  ).filter((v): v is string => !!v)
  return values.filter(v => !/^(?:not (?:disclosed|specified|announced|available)|none|n\/?a|open until filled|until filled|rolling(?: applications)?)[.!]?$/i.test(v))
}
function resolveDeadline(structured: unknown[], text: string) {
  const raw = [...structured.filter(v => v !== undefined && v !== null && v !== ''), ...explicitDates(text)]
  const dates = raw.map(dateValue)
  if (dates.some(d => d === null)) throw new Hold('unparseable-deadline')
  const known = dates.filter((d): d is string => d !== null)
  const instants = known.filter(d => d.includes('T')).map(d => Date.parse(d))
  if (new Set(known.map(d => d.slice(0, 10))).size > 1 || new Set(instants).size > 1)
    throw new Hold('conflicting-deadlines')
  return known.find(d => d.includes('T')) || known[0] || null
}
function validPage(p: Page) {
  if (p.status === 404 || p.status === 410) throw new Closed()
  if (p.status !== 200) throw new Hold('source-unavailable')
  const parsed = parsePage(p)
  if (parsed.challenge) throw new Hold('access-challenge')
  if (parsed.closed) throw new Closed()
  return parsed
}
type Source = {
  company: string
  role: string
  reqId: string
  locations: string[]
  text: string
  datePosted?: unknown
  validThrough?: unknown
  employment?: unknown
  workplace?: unknown
  skills?: unknown
  education?: unknown
  experience?: unknown
  salary?: unknown
  sourceUrl: string
  applyUrl: string
  countryIndia: boolean
}
function locationStrings(post: Obj) {
  const locations: string[] = []
  let india = false
  for (const x of arr(post.jobLocation)) {
    const a = obj(obj(x).address)
    const country = clean(obj(a.addressCountry).name || a.addressCountry, 60)
    if (/^(?:india|in|ind)$/i.test(country)) india = true
    const city = clean(a.addressLocality || a.addressRegion || obj(x).name, 80)
    if (city) locations.push(city)
  }
  for (const x of arr(post.applicantLocationRequirements)) {
    if (/^(?:india|in|ind)$/i.test(clean(obj(x).name || x, 60))) india = true
  }
  if (!locations.length && india && clean(post.jobLocationType).toUpperCase() === 'TELECOMMUTE')
    locations.push('India')
  return { locations: unique(locations, 6), india }
}
function identifier(post: Obj) {
  const id = obj(post.identifier).value ?? post.identifier
  return typeof id === 'number' ? String(id) : clean(id, 100)
}
function sameRecord(a: Obj, b: Obj) {
  return (
    !!identifier(a) &&
    locationStrings(a).india === locationStrings(b).india &&
    identifier(a) === identifier(b) &&
    eq(a.title, b.title) &&
    eq(obj(a.hiringOrganization).name, obj(b.hiringOrganization).name) &&
    JSON.stringify(locationStrings(a).locations.sort()) ===
      JSON.stringify(locationStrings(b).locations.sort())
  )
}
function record(src: Source, owner: { id: string; company: string; prefix: string }, now: number): Job {
  if (!eq(src.company, owner.company)) throw new Hold('employer-name-mismatch')
  if (!src.role || !src.reqId || !src.locations.length || !src.countryIndia)
    throw new Hold('missing-role-id-or-india-location')
  if (!belongs(src.sourceUrl, owner.prefix) || !belongs(src.applyUrl, owner.prefix))
    throw new Hold('application-outside-tenant')
  const text = src.text
  const dl = resolveDeadline([src.validThrough], text)
  const timezone = 'Asia/Kolkata'
  const declared =
    arr(src.employment)
      .map((x) => clean(x, 40))
      .join(' ') +
    ' ' +
    label(text, /^employment type\s*[:–-]\s*(.+)$/i)
  const employ = /full[- _]?time/i.test(declared)
    ? 'Full-time'
    : /part[- _]?time/i.test(declared)
      ? 'Part-time'
      : /contract/i.test(declared)
        ? 'Contract'
        : /temporary/i.test(declared)
          ? 'Temporary'
          : null
  const opportunityTypes = unique([
    /\bintern(?:ship)?\b/i.test(src.role + ' ' + declared) ? 'Internship' : '',
    /\bapprentice(?:ship)?\b/i.test(src.role + ' ' + declared) ? 'Apprenticeship' : '',
    /off[- ]campus/i.test(label(text, /^(?:hiring type|opportunity type)\s*[:–-]\s*(.+)$/i))
      ? 'Off-campus'
      : '',
  ])
  const expText = label(text, /^(?:experience(?: required)?|years of experience)\s*[:–-]\s*(.+)$/i)
  const years = expText.match(/^(\d{1,2})(?:\s*(?:[-–]|to)\s*(\d{1,2}))?\s*(?:\+\s*)?years?\b/i)
  const months = obj(src.experience).monthsOfExperience
  const min =
    typeof months === 'number' && Number.isFinite(months) && months >= 0
      ? months / 12
      : years
        ? Number(years[1])
        : null
  const max = years?.[2] ? Number(years[2]) : null
  const experienceLevels = unique([
    /\bfreshers?\b|\bno (?:prior )?experience\b/i.test(expText) || min === 0 ? 'Fresher' : '',
    (min !== null && min > 0) || (max !== null && max > 0) ? 'Experienced' : '',
  ])
  const batch = label(
    text,
    /^(?:eligible batches|graduation batch(?:es)?|passing years?|batch eligibility)\s*[:–-]\s*(.+)$/i,
  )
  const eligibleBatches =
    /^[\s\d,;/&-]+$/.test(batch) && !/\d{4}\s*[-–]\s*\d{4}/.test(batch)
      ? [...new Set((batch.match(/\b(?:19|20)\d{2}\b/g) || []).map(Number))]
      : []
  const qual = arr(src.education).flatMap((x) => split(clean(obj(x).credentialCategory || x, 350)))
  const qualifications = unique(
    [
      ...qual,
      ...split(label(text, /^(?:qualifications?|education(?: requirements)?|degree)\s*[:–-]\s*(.+)$/i)),
    ],
    6,
  )
  const requiredSkills = unique(
    [
      ...arr(src.skills).flatMap((x) => split(clean(x, 350))),
      ...split(label(text, /^(?:required skills|technical skills|skills required)\s*[:–-]\s*(.+)$/i)),
    ],
    10,
  )
  const preferredSkills = split(
    label(text, /^(?:preferred skills|nice to have)\s*[:–-]\s*(.+)$/i),
  ).slice(0, 5)
  const workplace =
    clean(src.workplace, 40) +
    ' ' +
    label(text, /^(?:work mode|workplace type|work arrangement)\s*[:–-]\s*(.+)$/i)
  const workMode = /telecommute|^remote|\bremote\b/i.test(workplace)
    ? 'Remote'
    : /\bhybrid\b/i.test(workplace)
      ? 'Hybrid'
      : /on[- ]?site|in[- ]office/i.test(workplace)
        ? 'On-site'
        : null
  const salary = obj(src.salary),
    val = obj(salary.value)
  const validMoney = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null)
  const period = clean(val.unitText, 30).toLowerCase()
  const currency = clean(salary.currency, 3).toUpperCase()
  const disclosed =
    /^[A-Z]{3}$/.test(currency) && ['hour', 'day', 'week', 'month', 'year'].includes(period)
  const salaryMin = disclosed ? validMoney(val.minValue ?? val.value) : null,
    salaryMax = disclosed ? validMoney(val.maxValue ?? val.value) : null
  const posted = dateValue(src.datePosted)
  const digest = createHash('sha256')
    .update(owner.id + '\0' + src.reqId.toLowerCase())
    .digest('hex')
    .slice(0, 12)
  const key = 'job-' + digest
  const eligibility = [
    qualifications.length ? 'Education: ' + qualifications.join(', ') : '',
    eligibleBatches.length ? 'Batches: ' + eligibleBatches.join(', ') : '',
    min !== null ? 'Experience: ' + min + (max !== null ? '–' + max : '+') + ' years' : '',
    experienceLevels.length ? experienceLevels.join(' / ') : '',
  ]
    .filter(Boolean)
    .join('. ')
  // Original compact factual summary, never reproduce the employer's prose or the intermediary's text.
  const summary =
    owner.company +
    ' lists ' +
    src.role +
    ' in ' +
    src.locations.join(', ') +
    '. ' +
    [
      employ ? employ + ' role.' : '',
      workMode ? 'Work arrangement: ' + workMode + '.' : '',
      requiredSkills.length ? 'Listed skills: ' + requiredSkills.join(', ') + '.' : '',
      eligibility ? eligibility + '.' : '',
    ]
      .filter(Boolean)
      .join(' ')
  const j = jobSchema.parse({
    id: key,
    slug: (slug(owner.company + ' ' + src.role) || 'role') + '-' + digest,
    employerId: owner.id,
    company: owner.company,
    companyLogo: null,
    role: src.role,
    team: null,
    reqId: src.reqId,
    summary,
    responsibilities: [],
    locations: src.locations,
    workMode,
    employmentType: employ,
    opportunityTypes,
    experienceLevels,
    experienceMin: min,
    experienceMax: max,
    eligibleBatches,
    qualifications,
    eligibility: eligibility || null,
    requiredSkills,
    preferredSkills,
    salaryMin,
    salaryMax,
    stipend: null,
    currency: salaryMin !== null || salaryMax !== null ? currency : null,
    compensationPeriod: salaryMin !== null || salaryMax !== null ? period : null,
    postedOn: posted?.slice(0, 10) || null,
    addedOn: new Date(now).toISOString(),
    deadline: dl,
    deadlineTimezone: dl === null ? null : timezone,
    verifiedOn: day(now),
    status: 'live',
    applyUrl: officialUrl(src.applyUrl).href,
    sourceUrl: officialUrl(src.sourceUrl).href,
    applicationSteps: [
      'Review the full role and eligibility on the official employer page.',
      'Use the employer’s application form to apply.',
    ],
    preparationResources: [],
  })
  validate([j], { [owner.id]: owner }, now)
  if (!state(j, now).active) throw new Closed()
  return j
}
function visiblePosting(parsed: ReturnType<typeof parsePage>): Obj[] {
  if (parsed.ld.length) return parsed.ld
  // No inference from URL, city name, page title, or intermediary claims.
  const one = (re: RegExp) => {
    const found = unique(lines(parsed.text).map((row) => row.match(re)?.[1]?.trim() || ''))
    return found.length === 1 ? found[0] : ''
  }
  const company = one(/^(?:company|employer|hiring organization)\s*[:–-]\s*(.+)$/i)
  const reqId = one(
    /^(?:job|requisition|posting|position)\s*(?:id|number|reference|code)\s*[:–-]\s*(.+)$/i,
  )
  const location = one(/^(?:job location|location|work location)\s*[:–-]\s*(.+)$/i)
  const countries = unique(lines(parsed.text).map((row) => row.match(/^country\s*[:–-]\s*(.+)$/i)?.[1]?.trim() || ''))
  const country = countries[0] || ''
  const inLocation = /,\s*India$/i.test(location)
  if (
    !company ||
    !/^[\w.-]{1,100}$/.test(reqId) ||
    unique(parsed.headings).length !== 1 ||
    !location ||
    countries.length > 1 ||
    (!inLocation && !/^(?:india|in|ind)$/i.test(country)) ||
    (country && !/^(?:india|in|ind)$/i.test(country))
  )
    return []
  return [
    {
      '@type': 'JobPosting',
      title: parsed.headings[0],
      identifier: reqId,
      hiringOrganization: { name: company },
      jobLocation: {
        address: { addressLocality: location.replace(/,\s*India$/i, ''), addressCountry: 'IN' },
      },
    },
  ]
}
function orgMatches(orgName: unknown, ownerCompany: string) {
  const raw = clean(orgName, 200)
  if (!raw) return false
  if (eq(raw, ownerCompany)) return true
  const base = raw.split(/\s*(?:\||—|–|\s-\s)\s*/)[0]
  return !!base && eq(base, ownerCompany)
}
function matchPosting(posts: Obj[], owner: { company: string }) {
  const matches = posts.filter((p) => orgMatches(obj(p.hiringOrganization).name, owner.company))
  if (posts.length !== 1 || matches.length !== 1) throw new Hold('ambiguous-or-missing-jobposting')
  return matches[0]
}
async function generic(
  p: Page,
  owner: { id: string; company: string; prefix: string },
  reader: Reader,
  now: number,
): Promise<Job> {
  const parsed = validPage(p),
    post = matchPosting(visiblePosting(parsed), owner),
    loc = locationStrings(post)
  const role = clean(post.title, 140),
    reqId = identifier(post)
  if (!role || !reqId) throw new Hold('missing-title-or-requisition')
  const postUrl = clean(post.url, 1600)
  if (postUrl && !belongs(postUrl, owner.prefix)) throw new Hold('jobposting-url-mismatch')
  const candidates = unique(
    parsed.links.filter((l) => l.applies && belongs(l.url, owner.prefix)).map((l) => l.url),
    5,
  )
  let applyUrl: string | undefined
  let applicationDeadline: unknown
  let applicationText = ''
  if (parsed.applyForm) applyUrl = p.url
  for (const url of candidates) {
    if (applyUrl) break
    try {
      const q = await reader(url)
      if (!belongs(q.url, owner.prefix)) continue
      const detail = validPage(q)
      const details = visiblePosting(detail)
      const same = details.length === 1 && sameRecord(post, details[0])
      // A matching official posting plus an actual application form, not a general career page.
      if (same && detail.applyForm) {
        applyUrl = q.url
        applicationDeadline = details[0].validThrough
        applicationText = textOf(cleanHtml(details[0].description)) + '\n' + detail.text
      }

    } catch (e) {
      if (e instanceof Closed) continue
    }
  }
  if (!applyUrl) throw new Hold('unconfirmed-application-form')
  return record(
    {
      company: clean(obj(post.hiringOrganization).name, 100),
      role,
      reqId,
      locations: loc.locations,
      text: textOf(cleanHtml(post.description)) + '\n' + parsed.text,
      datePosted: post.datePosted,
      validThrough: resolveDeadline([post.validThrough, applicationDeadline], textOf(cleanHtml(post.description)) + '\n' + parsed.text + '\n' + applicationText),
      employment: post.employmentType,
      workplace: post.jobLocationType,
      skills: post.skills,
      education: post.educationRequirements,
      experience: post.experienceRequirements,
      salary: post.baseSalary,
      sourceUrl: p.url,
      applyUrl,
      countryIndia: loc.india,
    },
    owner,
    now,
  )
}
function cleanHtml(v: unknown) {
  return typeof v === 'string' ? v.slice(0, 200000) : ''
}
function atsRef(url: string) {
  const u = new URL(url)
  let m
  if (
    (m = u.pathname.match(/^\/([\w-]+)\/([\da-f-]{16,})(?:\/apply)?\/?$/i)) &&
    /^jobs(?:\.eu)?\.lever\.co$/.test(u.hostname)
  )
    return { kind: 'lever', tenant: m[1], id: m[2], eu: u.hostname.includes('.eu.') }
  if (
    (m = u.pathname.match(/^\/([\w-]+)\/jobs\/(\d+)\/?$/)) &&
    /^(?:job-boards|boards)\.greenhouse\.io$/.test(u.hostname)
  )
    return { kind: 'greenhouse', tenant: m[1], id: m[2], eu: false }
}
function atsLocation(raw: unknown) {
  const values = arr(raw)
    .map((x) => clean(x, 100))
    .filter(Boolean)
  const india = values.some((v) => /\bindia\b/i.test(v))
  const locations = unique(
    values.map((v) => v.replace(/,\s*India\s*$/i, '').trim()),
    6,
  )
  return { india, locations }
}
async function ats(
  p: Page,
  owner: { id: string; company: string; prefix: string },
  reader: Reader,
  now: number,
  ref: NonNullable<ReturnType<typeof atsRef>>,
) {
  const parsed = validPage(p)
  const api =
    ref.kind === 'lever'
      ? 'https://api.' +
        (ref.eu ? 'eu.' : '') +
        'lever.co/v0/postings/' +
        ref.tenant +
        '/' +
        ref.id +
        '?mode=json'
      : 'https://boards-api.greenhouse.io/v1/boards/' +
        ref.tenant +
        '/jobs/' +
        ref.id +
        '?content=true&questions=true'
  const reply = await reader(api)
  if (reply.status === 404 || reply.status === 410) throw new Closed()
  if (
    new URL(reply.url).origin !== new URL(api).origin ||
    new URL(reply.url).pathname !== new URL(api).pathname ||
    reply.status !== 200
  )
    throw new Hold('ats-api-unavailable')
  let d: Obj
  try {
    d = obj(JSON.parse(reply.body))
  } catch {
    throw new Hold('ats-api-invalid')
  }
  if (String(d.id) !== ref.id) throw new Hold('ats-id-mismatch')
  const category = obj(d.categories)
  const role = clean(ref.kind === 'lever' ? d.text : d.title, 140)
  const ld = parsed.ld.find(
    (x) => eq(x.title, role) && eq(obj(x.hiringOrganization).name, owner.company),
  )
  const loc = ld ? locationStrings(ld) : undefined
  const fallback = atsLocation(
    ref.kind === 'lever' ? category.allLocations || category.location : obj(d.location).name,
  )
  const text = textOf(cleanHtml(ref.kind === 'lever' ? d.description : d.content)) + '\n' + parsed.text
  const source = clean(ref.kind === 'lever' ? d.hostedUrl : d.absolute_url, 1600)
  const apply = clean(ref.kind === 'lever' ? d.applyUrl : d.absolute_url, 1600)
  if (
    !source ||
    !apply ||
    !belongs(source, owner.prefix) ||
    !belongs(apply, owner.prefix) ||
    atsRef(source)?.id !== ref.id ||
    atsRef(apply)?.id !== ref.id
  )
    throw new Hold('ats-url-mismatch')
  if (![...parsed.headings, parsed.pageTitle].some((h) => norm(h).includes(norm(role))) && !ld)
    throw new Hold('ats-role-mismatch')
  const formPage = apply === p.url ? p : await reader(apply)
  if (!belongs(formPage.url, owner.prefix) || atsRef(formPage.url)?.id !== ref.id)
    throw new Hold('ats-application-mismatch')
  const form = validPage(formPage)
  const formLd = form.ld.find(
    (x) => eq(x.title, role) && eq(obj(x.hiringOrganization).name, owner.company),
  )
  const validThrough = resolveDeadline([ld?.validThrough, formLd?.validThrough], text + '\n' + form.text)
  // Public published ATS endpoint confirms availability; additionally require actual job-specific apply UI or question schema.
  const ghQuestions = Array.isArray(d.questions) && d.questions.length > 0
  const applyUi =
    form.applyForm ||
    form.links.some((l) => l.applies && belongs(l.url, owner.prefix) && atsRef(l.url)?.id === ref.id)
  if (!applyUi && !ghQuestions) throw new Hold('unconfirmed-application-form')
  const reqId = clean(d.requisition_id, 100) || ref.id
  const locs = loc?.locations.length ? loc.locations : fallback.locations
  return record(
    {
      company: owner.company,
      role,
      reqId,
      locations: locs,
      text,
      datePosted: ld?.datePosted,
      validThrough,
      employment: ld?.employmentType || category.commitment,
      workplace: ld?.jobLocationType || d.workplaceType,
      skills: ld?.skills,
      education: ld?.educationRequirements,
      experience: ld?.experienceRequirements,
      salary: ld?.baseSalary,
      sourceUrl: source,
      applyUrl: formPage.url,
      countryIndia: !!loc?.india || fallback.india,
    },
    owner,
    now,
  )
}

export async function extractOfficial(url: string, owners: Employers, reader: Reader, now = Date.now()) {
  const owner = employerFor(url, owners)
  if (!owner) throw new Hold('unapproved-employer')
  const p = await reader(officialUrl(url).href)
  if (!belongs(p.url, owner.prefix)) throw new Hold('redirect-outside-employer')
  const ref = atsRef(p.url)
  return ref ? ats(p, owner, reader, now, ref) : generic(p, owner, reader, now)
}
export function extractUrls(text: string, hidden: string[] = []) {
  return unique(
    [...hidden, ...(text.match(/https:\/\/[^\s<>"']+/gi) || [])].map((v) => {
      try {
        return safeUrl(v.replace(/[)\],.!;]+$/g, '')).href
      } catch {
        return ''
      }
    }),
    5,
  )
}
function jobPath(value: string) {
  try {
    const u = officialUrl(value)
    return /\/(?:jobs?|careers?|positions?|vacancies|requisitions?)\/(?:[^/]+\/){0,3}[^/]+\/?$/i.test(
      u.pathname,
    )
  } catch {
    return false
  }
}
export type Discovery = {
  jobs: Job[]
  held: { reason: string; candidate?: string; company?: string; suggestedPrefix?: string }[]
}
export async function discover(
  urls: string[],
  owners: Employers,
  reader: Reader,
  now = Date.now(),
): Promise<Discovery> {
  const jobs: Job[] = [],
    held: Discovery['held'] = [],
    seen = new Set<string>()
  const queue = urls.slice(0, 5).map((url) => ({ url, depth: 0 }))
  while (queue.length && seen.size < 12 && jobs.length < 4) {
    const { url, depth } = queue.shift()!
    if (seen.has(url)) continue
    seen.add(url)
    try {
      if (employerFor(url, owners)) {
        const j = await extractOfficial(url, owners, reader, now)
        if (!jobs.some((x) => x.id === j.id)) jobs.push(j)
        continue
      }
      const p = await reader(url)
      if (employerFor(p.url, owners)) {
        const j = await extractOfficial(p.url, owners, reader, now)
        if (!jobs.some((x) => x.id === j.id)) jobs.push(j)
        continue
      }
      const parsed = validPage(p)
      if (
        parsed.ld.some((x) => typeIs(x, 'JobPosting')) ||
        supported.test(new URL(p.url).hostname) ||
        jobPath(p.url)
      ) {
        try {
          const ref = atsRef(p.url),
            u = officialUrl(p.url)
          const company =
            parsed.ld.length === 1 ? clean(obj(parsed.ld[0].hiringOrganization).name, 100) : ''
          held.push({
            reason: 'unapproved-employer-or-intermediary',
            candidate: u.href,
            company: company || undefined,
            suggestedPrefix: ref
              ? u.origin + '/' + ref.tenant + (ref.kind === 'greenhouse' ? '/jobs/' : '/')
              : undefined,
          })
        } catch {
          held.push({ reason: 'unapproved-employer-or-intermediary' })
        }
      }
      if (depth < 2) {
        const ranked = parsed.links
          .filter((l) => employerFor(l.url, owners) || l.applies || !!atsRef(l.url) || jobPath(l.url))
          .sort(
            (a, b) =>
              Number(!!employerFor(b.url, owners)) - Number(!!employerFor(a.url, owners)) ||
              Number(!!atsRef(b.url)) - Number(!!atsRef(a.url)),
          )
        for (const l of ranked.slice(0, 6)) {
          // Only follow job/apply links; do not spider unrelated content.
          const u = safeUrl(l.url)
          if (!sensitivePath.test(u.pathname) && !seen.has(u.href))
            queue.push({ url: u.href, depth: depth + 1 })
        }
      }
    } catch (e) {
      let candidate: string | undefined
      if (employerFor(url, owners) || atsRef(url) || jobPath(url))
        try {
          candidate = officialUrl(url).href
        } catch {}
      held.push({ reason: e instanceof Hold ? e.code : 'extraction-failed', candidate })
    }
  }
  if (!jobs.length && !held.length) held.push({ reason: 'no-official-application-link-found' })
  return { jobs, held: held.slice(0, 8) }
}
