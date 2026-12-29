import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { Hold, Closed, safeUrl, publicV4, robotsAllows, readRobots } from '../scripts/intake/network.ts'
import {
  belongs,
  officialUrl,
  validPrefix,
  validateRegistry,
  extractUrls,
  discover,
  extractOfficial,
  parsePage,
} from '../scripts/intake/extract.ts'
import { createProcessor, signature, makePreview, poll, recheck } from '../scripts/intake/bot.ts'
import { createStore } from '../scripts/intake/store.ts'
import { createBatch, BATCH_SUBJECT } from '../scripts/intake/batch.ts'
import { validate } from '../src/lib/schema.ts'
const now = Date.parse('2026-12-28T06:00:00Z')
const prefix = 'https://careers.example.com/jobs/'
const url = prefix + 'r-731'
const apply = prefix + 'r-731/apply'
const article = 'https://leads.example.net/news/role'
const owners = { example: { company: 'Example Company', prefix } }
const posting = {
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Software Developer Trainee',
  identifier: { '@type': 'PropertyValue', value: 'R-731' },
  hiringOrganization: { '@type': 'Organization', name: 'Example Company' },
  jobLocation: {
    '@type': 'Place',
    address: { '@type': 'PostalAddress', addressLocality: 'Hyderabad', addressCountry: 'IN' },
  },
  url,
  datePosted: '2026-12-20',
  validThrough: '2026-12-30',
  employmentType: 'FULL_TIME',
  educationRequirements: { credentialCategory: 'B.Tech' },
  skills: 'Python, SQL',
  description:
    '<p>Eligible batches: 2025, 2026</p><p>Experience: 0–1 years</p><p>Work mode: Hybrid</p><p>Preferred skills: Docker</p>',
  baseSalary: { currency: 'INR', value: { minValue: 25000, maxValue: 35000, unitText: 'MONTH' } },
}
const page = (url, body, status = 200, contentType = 'text/html') => ({ url, body, status, contentType })
const jd = (post = posting, more = '<a href="' + apply + '">Apply now</a>') =>
  '<html><head><title>' +
  post.title +
  '</title><script type="application/ld+json">' +
  JSON.stringify(post) +
  '</script></head><body><h1>' +
  post.title +
  '</h1>' +
  more +
  '</body></html>'
const form =
  '<form><label>Email <input type="email"></label><label>Resume <input type="file"></label><button>Submit application</button></form>'
const fixture = {
  [article]: page(
    article,
    '<article><h1>Hiring announcement</h1><p>Forwarded article</p><a href="' +
      url +
      '?utm_source=forward">Apply Here</a></article>',
  ),
  [url]: page(url, jd()),
  [apply]: page(apply, jd(posting, form)),
}
function mockReader(overrides = {}) {
  const calls = []
  const reader = async (u) => {
    calls.push(u)
    const r = { ...fixture, ...overrides }[u]
    if (!r) throw new Hold('fixture-not-found')
    return r
  }
  reader.calls = calls
  return reader
}
test('reject malicious and non-HTTPS destinations', () => {
  for (const input of [
    'http://example.com/x',
    'https://127.0.0.1/a',
    'https://[::1]/',
    'https://169.254.169.254/latest',
    'https://0x7f000001/',
    'https://user:pass@example.com/x',
    'https://example.com:444/a',
    'https://x.local/a',
    'https://example.com/%2fsecret',
    'https://example.com/\\evil',
    'https://example.com./a',
    'https://2130706433/',
  ])
    assert.throws(() => safeUrl(input), Hold)
  for (const ip of [
    '127.0.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '10.1.2.3',
    '100.64.0.1',
    '100.127.1.1',
    '172.16.1.1',
    '172.31.255.254',
    '198.18.0.1',
    '203.0.113.8',
    '::ffff:127.0.0.1',
    '224.1.2.3',
    '255.255.255.255',
  ])
    assert.equal(publicV4(ip), false, ip)
  assert.equal(publicV4('8.8.8.8'), true)
})
test('robots groups, allow override, wildcard and exact path', () => {
  assert.equal(
    robotsAllows('User-agent: *\nDisallow: /jobs/\nAllow: /jobs/public/', '/jobs/private/'),
    false,
  )
  assert.equal(
    robotsAllows('User-agent: *\nDisallow: /jobs/\nAllow: /jobs/public/', '/jobs/public/1'),
    true,
  )
  assert.equal(
    robotsAllows('User-agent: *\nDisallow: /\nUser-agent: HarshithJobsBot\nAllow: /jobs/', '/jobs/1'),
    true,
  )
  assert.equal(robotsAllows('User-agent: *\nDisallow: /job/*/private$', '/job/7/private'), false)
})
test('tenant restrictions and URL tracking normalization', () => {
  assert.equal(officialUrl(url + '?utm_source=x&jobId=731#apply').href, url + '?jobId=731')
  assert.throws(() => officialUrl(url + '?session=secret'), Hold)
  assert.throws(() => validPrefix('https://jobs.lever.co/'), Hold)
  assert.throws(() => validPrefix('https://boards.greenhouse.io/'), Hold)
  assert.throws(() => validPrefix('https://bit.ly/'), Hold)
  assert.equal(validPrefix('https://jobs.lever.co/company/'), 'https://jobs.lever.co/company/')
  assert.equal(
    validPrefix('https://job-boards.greenhouse.io/company/jobs/'),
    'https://job-boards.greenhouse.io/company/jobs/',
  )
  assert.equal(belongs('https://careers.example.com.attacker.net/jobs/a', prefix), false)
  assert.equal(belongs('https://careers.example.com/jobs-evil/a', prefix), false)
  assert.equal(belongs(url, prefix), true)
  assert.throws(
    () => validateRegistry({ ...owners, another: { company: 'Other', prefix: prefix + 'branch/' } }),
    Hold,
  )
})
test('forwarded message extracts bounded visible and hidden public links', () => {
  assert.deepEqual(
    extractUrls('See ' + article + '. Also http://x.test/ and https://127.0.0.1/', [
      'https://other.example.com/job',
    ]),
    ['https://other.example.com/job', article],
  )
  assert.equal(
    extractUrls(Array.from({ length: 15 }, (_, i) => 'https://x.example.com/' + i).join(' ')).length,
    5,
  )
})
test('article -> official structured job -> matching application, all fields', async () => {
  const reader = mockReader()
  const out = await discover([article], owners, reader, now)
  assert.equal(out.jobs.length, 1)
  const j = out.jobs[0]
  assert.equal(j.company, 'Example Company')
  assert.equal(j.role, 'Software Developer Trainee')
  assert.equal(j.applyUrl, apply)
  assert.equal(j.sourceUrl, url)
  assert.deepEqual(j.locations, ['Hyderabad'])
  assert.deepEqual(j.eligibleBatches, [2025, 2026])
  assert.deepEqual(j.experienceLevels, ['Fresher', 'Experienced'])
  assert.equal(j.experienceMin, 0)
  assert.equal(j.experienceMax, 1)
  assert.equal(j.workMode, 'Hybrid')
  assert.equal(j.employmentType, 'Full-time')
  assert.deepEqual(j.requiredSkills, ['Python', 'SQL'])
  assert.deepEqual(j.preferredSkills, ['Docker'])
  assert.deepEqual(j.qualifications, ['B.Tech'])
  assert.equal(j.salaryMin, 25000)
  assert.equal(j.salaryMax, 35000)
  assert.equal(j.deadline, '2026-12-30')
  assert.equal(j.verifiedOn, '2026-12-28')
  assert.equal(j.preparationResources.length, 0)
  assert.ok(j.summary.includes('Example Company lists'))
  assert.ok(!JSON.stringify(j).includes(article))
  assert.equal(validate([j], owners, now).length, 1)
})
test('no inferred unknown fields or vague year range', async () => {
  const p = {
    ...posting,
    description: '<p>2025 is a year of investment.</p><p>Eligible batches: 2024-2026</p>',
    skills: undefined,
    educationRequirements: undefined,
    baseSalary: undefined,
    employmentType: undefined,
  }
  const j = await extractOfficial(
    url,
    owners,
    mockReader({ [url]: page(url, jd(p)), [apply]: page(apply, jd(p, form)) }),
    now,
  )
  assert.deepEqual(j.eligibleBatches, [])
  assert.deepEqual(j.requiredSkills, [])
  assert.equal(j.eligibility, null)
  assert.equal(j.salaryMin, null)
  assert.equal(j.workMode, null)
})
test('explicit textual deadline and undisclosed deadline allowed; expired deadline held', async () => {
  const p = {
    ...posting,
    validThrough: undefined,
    description: '<p>Application deadline: 30 December 2026</p>',
  }
  assert.equal(
    (
      await extractOfficial(
        url,
        owners,
        mockReader({ [url]: page(url, jd(p)), [apply]: page(apply, jd(p, form)) }),
        now,
      )
    ).deadline,
    '2026-12-30',
  )
  const none = { ...posting, validThrough: undefined, description: '<p>Apply soon.</p>' }
  const unknown = await extractOfficial(
    url, owners, mockReader({ [url]: page(url, jd(none)), [apply]: page(apply, jd(none, form)) }), now,
  )
  assert.equal(unknown.deadline, null)
  assert.equal(unknown.deadlineTimezone, null)
  assert.match(makePreview(unknown, 'test-secret').text, /Deadline: Not disclosed/)
  await assert.rejects(
    extractOfficial(url, owners, mockReader(), Date.parse('2026-12-31T00:00Z')),
    Closed,
  )
})
test('unknown employer or aggregator cannot publish', async () => {
  const out = await discover([article], {}, mockReader(), now)
  assert.equal(out.jobs.length, 0)
  assert.ok(out.held.some((x) => x.candidate === url))
  await assert.rejects(extractOfficial(url, {}, mockReader(), now), /unapproved-employer/)
})
test('blocked page, redirected tenant, mismatched employer and missing apply form hold', async () => {
  await assert.rejects(
    extractOfficial(url, owners, mockReader({ [url]: page(url, '<h1>Verify you are human</h1>') }), now),
    /access-challenge/,
  )
  await assert.rejects(
    extractOfficial(
      url,
      owners,
      mockReader({ [url]: page('https://evil.example.net/jobs/r-731', jd()) }),
      now,
    ),
    /redirect-outside-employer/,
  )
  await assert.rejects(
    extractOfficial(
      url,
      owners,
      mockReader({ [url]: page(url, jd({ ...posting, hiringOrganization: { name: 'Unrelated' } })) }),
      now,
    ),
    /ambiguous/,
  )
  await assert.rejects(
    extractOfficial(
      url,
      owners,
      mockReader({ [apply]: page(apply, jd(posting, 'No application form')) }),
      now,
    ),
    /unconfirmed-application-form/,
  )
  await assert.rejects(
    extractOfficial(
      url,
      owners,
      mockReader({ [apply]: page(apply, jd({ ...posting, identifier: { value: 'R-999' } }, form)) }),
      now,
    ),
    /unconfirmed-application-form/,
  )
})
test('multiple structured roles, country missing and no confirmed application are held', async () => {
  const many = jd(posting).replace(
    JSON.stringify(posting),
    JSON.stringify([posting, { ...posting, identifier: { value: '2' } }]),
  )
  await assert.rejects(
    extractOfficial(url, owners, mockReader({ [url]: page(url, many) }), now),
    /ambiguous/,
  )
  const foreign = { ...posting, jobLocation: { address: { addressLocality: 'Hyderabad' } } }
  await assert.rejects(
    extractOfficial(
      url,
      owners,
      mockReader({ [url]: page(url, jd(foreign)), [apply]: page(apply, jd(foreign, form)) }),
      now,
    ),
    /missing-role-id-or-india-location/,
  )
})
test('closed official posting identified; legitimate content not interpreted as HTML script', async () => {
  await assert.rejects(
    extractOfficial(url, owners, mockReader({ [url]: page(url, '', 404) }), now),
    Closed,
  )
  assert.equal(
    parsePage(page(url, '<script>verify you are human</script><h1>Job</h1>')).challenge,
    false,
  )
})
test('Lever public-published API and matching application page', async () => {
  const id = '6a8e1f70-2d89-4321-a123-901234567890',
    host = 'https://jobs.lever.co/example/',
    src = host + id,
    dest = src + '/apply'
  const api = 'https://api.lever.co/v0/postings/example/' + id + '?mode=json'
  const p = { ...posting, url: src, identifier: { value: id } }
  const read = mockReader({
    [src]: page(src, jd(p, '<a href="' + dest + '">Apply now</a>')),
    [dest]: page(dest, jd(p, form)),
    [api]: page(
      api,
      JSON.stringify({
        id,
        text: p.title,
        hostedUrl: src,
        applyUrl: dest,
        categories: { location: 'Hyderabad, India', commitment: 'Full-time' },
        description: p.description,
      }),
      200,
      'application/json',
    ),
  })
  const j = await extractOfficial(
    src,
    { example: { company: 'Example Company', prefix: host } },
    read,
    now,
  )
  assert.equal(j.applyUrl, dest)
  assert.equal(j.reqId, id)
  const closed = mockReader({ [src]: page(src, jd(p)), [api]: page(api, '', 404) })
  await assert.rejects(
    extractOfficial(src, { example: { company: 'Example Company', prefix: host } }, closed, now),
    Closed,
  )
})
test('Greenhouse public API questions and confirmed job page', async () => {
  const host = 'https://job-boards.greenhouse.io/example/jobs/',
    src = host + '731',
    api = 'https://boards-api.greenhouse.io/v1/boards/example/jobs/731?content=true&questions=true'
  const p = { ...posting, url: src }
  const j = await extractOfficial(
    src,
    { example: { company: 'Example Company', prefix: host } },
    mockReader({
      [src]: page(src, jd(p, '<button>Apply</button>')),
      [api]: page(
        api,
        JSON.stringify({
          id: 731,
          title: p.title,
          absolute_url: src,
          requisition_id: 'R-731',
          location: { name: 'Hyderabad, India' },
          content: p.description,
          questions: [{ label: 'Email' }],
        }),
        200,
        'application/json',
      ),
    }),
    now,
  )
  assert.equal(j.reqId, 'R-731')
  assert.equal(j.applyUrl, src)
})
function machine(overrides = {}) {
  let data = { jobs: [], employers: owners, pending: [{ company: 'Example Company', reqId: 'R-731' }] }
  const sent = [],
    cleared = [],
    calls = [],
    changes = []
  const telegram = {
    send: async (text, keyboard) => sent.push({ text, keyboard }),
    answer: async () => {},
    clear: async (id) => cleared.push(id),
    updates: async (offset) => {
      calls.push(offset)
      return []
    },
    botId: async () => 99,
  }
  const store = {
    load: () => structuredClone(data),
    save: async (next, reason) => {
      changes.push(reason)
      data = structuredClone(next)
    },
  }
  const processor = createProcessor({
    telegram,
    owner: '42',
    botId: 99,
    signingSecret: 'test-secret-not-production',
    store,
    reader: mockReader(overrides),
    clock: () => now,
    siteUrl: 'https://jobs.example.org/portal/',
  })
  const msg = (text, owner = 42) => ({
    update_id: 1,
    message: {
      text,
      date: now / 1000,
      message_id: 3,
      chat: { id: owner, type: 'private' },
      from: { id: owner },
    },
  })
  const callback = (preview, action = 'a', owner = 42, date = now / 1000) => ({
    update_id: 2,
    callback_query: {
      id: 'cb',
      from: { id: owner },
      data: preview.keyboard[0][action === 'a' ? 0 : 1].callback_data,
      message: {
        message_id: 9,
        date,
        text: preview.text,
        chat: { id: 42, type: 'private' },
        from: { id: 99, is_bot: true },
      },
    },
  })
  return { process: processor, telegram, store, sent, cleared, changes, calls, msg, callback }
}
test('private owner-only intake, approval publishes exactly once, removes matching pending lead', async () => {
  const m = machine()
  await m.process(m.msg(article, 7))
  assert.equal(m.sent.length, 0)
  await m.process(m.msg(article))
  assert.equal(m.store.load().jobs.length, 0)
  const p = m.sent.at(-1)
  assert.match(p.text, /REVIEW JOB/)
  await m.process(m.callback(p, 'a', 7))
  assert.equal(m.store.load().jobs.length, 0)
  await m.process(m.callback(p))
  assert.equal(m.store.load().jobs.length, 1)
  assert.equal(m.store.load().pending.length, 0)
  assert.equal(m.changes.length, 1)
  await m.process(m.callback(p))
  assert.equal(m.changes.length, 1)
})
test('real repeated approval callbacks in a single batch commit one job', async () => {
  const m = machine()
  await m.process(m.msg(article))
  const preview = m.sent.at(-1)
  const batch = createBatch(m.store, m.telegram)
  const process = createProcessor({
    telegram: batch.telegram,
    owner: '42',
    botId: 99,
    signingSecret: 'test-secret-not-production',
    store: batch.store,
    reader: mockReader(),
    clock: () => now,
    siteUrl: 'https://jobs.example.org/portal/',
  })
  await process(m.callback(preview))
  await process(m.callback(preview))
  assert.equal(m.store.load().jobs.length, 0)
  assert.equal(batch.store.load().jobs.length, 1)
  assert.equal(m.sent.length, 1)
  await batch.flush()
  assert.deepEqual(m.changes, [BATCH_SUBJECT])
  assert.equal(m.store.load().jobs.length, 1)
  assert.match(m.sent.at(-1).text, /already listed/)
})
test('reject, expired callback, forged signature or foreign bot not published', async () => {
  for (const scenario of ['reject', 'expired', 'forged', 'foreign-bot']) {
    const m = machine()
    await m.process(m.msg(article))
    const p = m.sent.at(-1)
    const c = m.callback(
      p,
      scenario === 'reject' ? 'r' : 'a',
      42,
      scenario === 'expired' ? (now - 86401000) / 1000 : now / 1000,
    )
    if (scenario === 'forged') c.callback_query.data = 'a:' + 'A'.repeat(43)
    if (scenario === 'foreign-bot') c.callback_query.message.from.id = 100
    await m.process(c)
    assert.equal(m.changes.length, 0, scenario)
  }
})
test('changed details require new approval', async () => {
  const j = await extractOfficial(url, owners, mockReader(), now)
  const p = makePreview(j, 'test-secret-not-production')
  const changed = { ...posting, validThrough: '2026-12-31' }
  const m = machine({ [url]: page(url, jd(changed)), [apply]: page(apply, jd(changed, form)) })
  await m.process(m.callback(p))
  assert.equal(m.changes.length, 0)
  assert.match(m.sent.at(-1).text, /2026-12-31/)
  assert.notEqual(m.sent.at(-1).keyboard[0][0].callback_data, p.keyboard[0][0].callback_data)
  assert.equal(
    signature(j, 'test-secret-not-production'),
    signature(
      { ...j, addedOn: new Date().toISOString(), verifiedOn: '2026-12-29' },
      'test-secret-not-production',
    ),
  )
})
test('trusted tenant command explicit, never grants broad ATS root', async () => {
  const m = machine()
  await m.process(m.msg('/trust other | Other Co | https://jobs.lever.co/'))
  assert.equal(m.changes.length, 0)
  await m.process(m.msg('/trust other | Other Co | https://jobs.lever.co/other/'))
  assert.equal(m.store.load().employers.other.prefix, 'https://jobs.lever.co/other/')
  assert.equal(m.store.load().jobs.length, 0)
})
test('poll acknowledges only completed updates and retries processing failures', async () => {
  const offsets = [],
    processed = []
  const t = {
    updates: async (offset) => {
      offsets.push(offset)
      return offset === undefined ? [{ update_id: 2 }, { update_id: 1 }] : []
    },
  }
  await assert.rejects(
    poll(t, async (u) => {
      processed.push(u.update_id)
      if (u.update_id === 2) throw Error('failed')
    }),
    /failed/,
  )
  assert.deepEqual(processed, [1, 2])
  assert.deepEqual(offsets, [undefined, 2])
})
test('scheduled recheck closes expired and explicit closed, never challenges', async () => {
  const m = machine()
  await m.process(m.msg(article))
  await m.process(m.callback(m.sent.at(-1)))
  await recheck(
    m.store,
    mockReader({ [url]: page(url, '<h1>Verify you are human</h1>') }),
    m.telegram,
    Date.parse('2026-12-29T04:00Z'),
  )
  assert.equal(m.store.load().jobs[0].status, 'live')
  await recheck(
    m.store,
    mockReader({ [url]: page(url, '', 404) }),
    m.telegram,
    Date.parse('2026-12-29T04:00Z'),
  )
  assert.equal(m.store.load().jobs[0].status, 'closed')
})
test('real publisher fails closed outside explicitly enabled main Actions run', async () => {
  const old = process.env.JOB_BOT_ENABLED
  process.env.JOB_BOT_ENABLED = 'false'
  try {
    const store = createStore(process.cwd())
    await assert.rejects(store.save(store.load(), 'should not write'), /publishing-not-authorized/)
  } finally {
    if (old === undefined) delete process.env.JOB_BOT_ENABLED
    else process.env.JOB_BOT_ENABLED = old
  }
})
test('publisher local integration: build gate, exact data-only commit, non-force push, rollback', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harshith-intake-test-'))
  const repo = path.join(dir, 'repo'),
    remote = path.join(dir, 'remote.git')
  fs.mkdirSync(repo)
  const git = (args, cwd = repo) =>
    execFileSync('git', args, { cwd, stdio: 'pipe', encoding: 'utf8' }).trim()
  const env = {
    GITHUB_ACTIONS: 'true',
    GITHUB_REF_NAME: 'main',
    JOB_BOT_ENABLED: 'true',
    GITHUB_EVENT_NAME: 'workflow_dispatch',
  }
  const old = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]))
  Object.assign(process.env, env)
  try {
    git(['init', '--bare', remote], dir)
    git(['init', '-b', 'main'])
    git(['config', 'user.name', 'Fixture'])
    git(['config', 'user.email', 'fixture@example.com'])
    fs.mkdirSync(path.join(repo, 'src/data'), { recursive: true })
    const write = (file, value) =>
      fs.writeFileSync(path.join(repo, file), JSON.stringify(value, null, 2) + '\n')
    const good = 'node -e "process.exit(0)"'
    write('package.json', { scripts: { 'check-jobs': good, test: good, check: good, build: good } })
    write('src/data/jobs.json', [])
    write('src/data/employers.json', owners)
    write('src/data/pending-jobs.json', [])
    git(['add', '.'])
    git(['commit', '-m', 'fixture start'])
    git(['remote', 'add', 'origin', remote])
    git(['push', 'origin', 'main'])
    const store = createStore(repo)
    const j = await extractOfficial(url, owners, mockReader(), now)
    await store.save({ ...store.load(), jobs: [j] }, 'Fixture approved job')
    const head = git(['rev-parse', 'HEAD'])
    assert.equal(git(['--git-dir', remote, 'rev-parse', 'refs/heads/main'], dir), head)
    assert.deepEqual(git(['diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD']).split('\n'), [
      'src/data/jobs.json',
    ])
    assert.equal(store.load().jobs.length, 1)
    write('package.json', {
      scripts: { 'check-jobs': good, test: good, check: good, build: 'node -e "process.exit(1)"' },
    })
    git(['add', 'package.json'])
    git(['commit', '-m', 'fixture gate failure'])
    git(['push', 'origin', 'main'])
    const before = git(['rev-parse', 'HEAD'])
    await assert.rejects(
      store.save({ ...store.load(), jobs: [{ ...j, status: 'closed' }] }, 'Should fail gate'),
      /publish-gate-failed/,
    )
    assert.equal(store.load().jobs[0].status, 'live')
    assert.equal(git(['rev-parse', 'HEAD']), before)
    assert.equal(git(['--git-dir', remote, 'rev-parse', 'refs/heads/main'], dir), before)
    assert.equal(git(['status', '--porcelain']), '')
  } finally {
    for (const [k, v] of Object.entries(old)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
test('conflicting deadlines held instead of choosing one', async () => {
  const p = { ...posting, description: '<p>Application deadline: 31 December 2026</p>' }
  await assert.rejects(
    extractOfficial(
      url,
      owners,
      mockReader({ [url]: page(url, jd(p)), [apply]: page(apply, jd(p, form)) }),
      now,
    ),
    /conflicting-deadlines/,
  )
})
test('do not retrieve personal-token URLs; official URL query limited to job identifiers', () => {
  assert.throws(
    () => safeUrl('https://careers.example.com/jobs/1?access_token=secret'),
    /private-or-sensitive-url/,
  )
  assert.throws(() => officialUrl('https://careers.example.com/jobs/1?candidateName=person'), Hold)
})

test('private catalog search and share emits only the specific site link', async () => {
  const m = machine()
  await m.process(m.msg(article))
  await m.process(m.callback(m.sent.at(-1)))
  const j = m.store.load().jobs[0]
  const count = m.sent.length
  await m.process(m.msg('/jobs', 7))
  await m.process(m.msg('/share ' + j.id, 7))
  assert.equal(m.sent.length, count)
  await m.process(m.msg('/jobs ' + j.company))
  assert.match(m.sent.at(-1).text, /1 matching jobs/)
  await m.process(m.msg('/share ' + j.id))
  assert.equal(m.sent.at(-1).text, 'https://jobs.example.org/portal/jobs/' + j.slug + '/')
  await m.process(m.msg('/close ' + j.id))
  await m.process(m.msg('/share ' + j.id))
  assert.match(m.sent.at(-1).text, /closed or expired/)
})

test('microdata posting with explicit schema properties and accessible apply button', async () => {
  const html = `<article itemscope itemtype="https://schema.org/JobPosting">
    <h1 itemprop="title">Software Developer Trainee</h1>
    <meta itemprop="identifier" content="R-731">
    <div itemprop="hiringOrganization" itemscope itemtype="https://schema.org/Organization">
      <span itemprop="name">Example Company</span>
    </div>
    <div itemprop="jobLocation" itemscope itemtype="https://schema.org/Place">
      <div itemprop="address" itemscope itemtype="https://schema.org/PostalAddress">
        <span itemprop="addressLocality">Hyderabad</span><meta itemprop="addressCountry" content="IN">
      </div>
    </div>
    <time itemprop="validThrough" datetime="2026-12-30">30 December 2026</time>
    <p itemprop="description">Experience: 0–1 years</p>
    <button data-href="r-731/apply" aria-label="Apply now"></button>
    </article>`
  const j = await extractOfficial(url, owners, mockReader({ [url]: page(url, html) }), now)
  assert.equal(j.applyUrl, apply)
  assert.equal(j.reqId, 'R-731')
  assert.equal(j.deadline, '2026-12-30')
})

const plainDetails = `<h1>Software Developer Trainee</h1>
<p>Company: Example Company</p><p>Requisition ID: R-731</p>
<p>Location: Hyderabad, India</p><p>Application deadline: 30 December 2026</p>
<p>Required skills: Python, SQL</p><p>Experience: 0–1 years</p>`
test('explicit plain HTML job details from trusted employer and job-specific form', async () => {
  const r = mockReader({
    [url]: page(url, plainDetails + '<a href="' + apply + '">Join us now</a>'),
    [apply]: page(apply, plainDetails + form),
  })
  const j = await extractOfficial(url, owners, r, now)
  assert.deepEqual(j.requiredSkills, ['Python', 'SQL'])
  assert.deepEqual(j.locations, ['Hyderabad'])
  assert.equal(j.applyUrl, apply)
})
test('plain HTML missing explicit India or conflicting company held; hidden link ignored', async () => {
  for (const body of [
    plainDetails.replace('Hyderabad, India', 'Hyderabad'),
    plainDetails + '<p>Company: Other Company</p>',
    plainDetails + '<p>Country: India</p><p>Country: Canada</p>',
    plainDetails + '<h1>Other Job</h1>',
  ]) {
    await assert.rejects(
      extractOfficial(url, owners, mockReader({ [url]: page(url, body + form) }), now),
      /ambiguous-or-missing-jobposting/,
    )
  }
  await assert.rejects(
    extractOfficial(
      url,
      owners,
      mockReader({
        [url]: page(
          url,
          plainDetails + '<div hidden>' + form + '<a href="' + apply + '">Apply</a></div>',
        ),
      }),
      now,
    ),
    /unconfirmed-application-form/,
  )
})
test('matching application heading cannot override contradictory structured metadata', async () => {
  const other = { ...posting, identifier: { value: 'R-7312' } }
  await assert.rejects(
    extractOfficial(
      url,
      owners,
      mockReader({
        [apply]: page(apply, jd(other, plainDetails + form)),
      }),
      now,
    ),
    /unconfirmed-application-form/,
  )
})
test('unlabelled job-path link from aggregator is discovered, not automatically trusted', async () => {
  const tenant = 'https://example.sensehq.com/careers/jobs/57729'
  const r = mockReader({
    [article]: page(article, '<a href="' + tenant + '">Software Developer</a>'),
    [tenant]: page(tenant, '<h1>Careers</h1>'),
  })
  const out = await discover([article], {}, r, now)
  assert.ok(r.calls.includes(tenant))
  assert.equal(out.jobs.length, 0)
  assert.ok(out.held.some((x) => x.candidate === tenant))
})
test('blocked SenseHQ-style link is held with candidate, never fetched through alternate route', async () => {
  const tenant = 'https://example.sensehq.com/careers/jobs/57729'
  const calls = []
  const out = await discover(
    [tenant],
    {},
    async (u) => {
      calls.push(u)
      throw new Hold('robots-unavailable')
    },
    now,
  )
  assert.deepEqual(calls, [tenant])
  assert.deepEqual(out.jobs, [])
  assert.deepEqual(out.held, [{ reason: 'robots-unavailable', candidate: tenant }])
})

test('robots fetch retries transient error once and follows safe same-origin redirect', async () => {
  const calls = []
  const origin = 'https://example.com'
  const rules = await readRobots(
    origin,
    async (u) => {
      calls.push(u.href)
      if (calls.length === 1) return page(u.href, '', 503, 'text/plain')
      if (calls.length === 2) return { ...page(u.href, '', 301), location: '/rules.txt' }
      return page(u.href, 'User-agent: *\nDisallow: /private', 200, 'text/plain')
    },
    async () => {},
  )
  assert.deepEqual(calls, [origin + '/robots.txt', origin + '/robots.txt', origin + '/rules.txt'])
  assert.equal(robotsAllows(rules, '/private'), false)
})
test('robots access denial, login HTML and cross-origin redirects fail closed', async () => {
  for (const r of [
    page('https://example.com/robots.txt', '', 403),
    page('https://example.com/robots.txt', '<html>Login</html>', 200, 'text/html'),
    {
      ...page('https://example.com/robots.txt', '', 301),
      location: 'https://other.example.com/robots.txt',
    },
  ]) {
    let count = 0
    await assert.rejects(
      readRobots(
        'https://example.com',
        async () => {
          count++
          return r
        },
        async () => {},
      ),
      /robots-unavailable/,
    )
    assert.equal(count, 1)
  }
})

test('undisclosed deadline still needs verified employer, matching application and signed approval', async () => {
  const p = { ...posting, validThrough: undefined }
  const overrides = { [url]: page(url, jd(p)), [apply]: page(apply, jd(p, form)) }
  await assert.rejects(extractOfficial(url, {}, mockReader(overrides), now), /unapproved-employer/)
  await assert.rejects(extractOfficial(url, owners, mockReader({ ...overrides, [apply]: page(apply, jd(p, 'No form')) }), now), /unconfirmed-application-form/)
  const m = machine(overrides)
  await m.process(m.msg(article))
  assert.equal(m.store.load().jobs.length, 0)
  assert.match(m.sent.at(-1).text, /Deadline: Not disclosed/)
  await m.process(m.callback(m.sent.at(-1)))
  assert.equal(m.store.load().jobs.length, 1)
  assert.equal(m.store.load().jobs[0].deadline, null)
  await m.process(m.msg(article))
  assert.equal(m.store.load().jobs.length, 1)
})
test('malformed or conflicting disclosed dates remain held, even on application page', async () => {
  for (const p of [
    { ...posting, validThrough: '2026-02-30' },
    { ...posting, validThrough: undefined, description: '<p>Closing date: Friday</p>' },
    { ...posting, validThrough: undefined, description: '<p>Closing date: 30 December 2026</p><p>Closing date: 31 December 2026</p>' },
  ]) {
    await assert.rejects(extractOfficial(url, owners, mockReader({ [url]: page(url, jd(p)), [apply]: page(apply, jd(p, form)) }), now), /unparseable-deadline|conflicting-deadlines/)
  }
  await assert.rejects(extractOfficial(url, owners, mockReader({
    [apply]: page(apply, jd({ ...posting, validThrough: '2026-12-31' }, form)),
  }), now), /conflicting-deadlines/)
})
test('daily recheck leaves a stale deadline-free role live, then restores verification or closes it', async () => {
  const p = { ...posting, validThrough: undefined }
  const overrides = { [url]: page(url, jd(p)), [apply]: page(apply, jd(p, form)) }
  const m = machine(overrides)
  await m.process(m.msg(article))
  await m.process(m.callback(m.sent.at(-1)))
  const later = Date.parse('2027-01-05T06:00:00Z')
  await recheck(m.store, mockReader({ [url]: page(url, '<h1>Verify you are human</h1>') }), m.telegram, later)
  assert.equal(m.store.load().jobs[0].status, 'live')
  assert.equal(m.store.load().jobs[0].verifiedOn, '2026-12-28')
  await recheck(m.store, mockReader(overrides), m.telegram, later)
  assert.equal(m.store.load().jobs[0].verifiedOn, '2027-01-05')
  assert.equal(m.store.load().jobs[0].status, 'live')
  await recheck(m.store, mockReader({ [url]: page(url, '', 404) }), m.telegram, later + 86400000)
  assert.equal(m.store.load().jobs[0].status, 'closed')
})
