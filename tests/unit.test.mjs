import test from 'node:test'
import assert from 'node:assert/strict'
import { validate } from '../src/lib/schema.ts'
import { select } from '../src/lib/filter.ts'
import { state, cutoff } from '../src/lib/time.ts'
import { simple, analyze } from '../src/lib/utility.ts'
import { parseKeys } from '../src/lib/storage.ts'
import { base, examples, employer } from './fixtures/jobs.mjs'
const now = Date.parse('2026-12-27T12:00Z'),
  end = Date.parse('2026-12-29T18:30Z')
test('combined filters', () =>
  assert.deepEqual(
    select(
      examples,
      'jobs',
      new URLSearchParams('batch=2026&location=Hyderabad&experience=fresher'),
      now,
    ),
    [base],
  ))
test('unknown batch excluded', () =>
  assert.equal(
    select([{ ...base, eligibleBatches: [] }], 'jobs', new URLSearchParams('batch=2026'), now).length,
    0,
  ))
test('salary units', () =>
  assert.deepEqual(
    select([{ ...base, compensationPeriod: 'year' }, base], 'jobs', new URLSearchParams('min=100'), now),
    [base],
  ))
test('before cutoff', () => assert.equal(state(base, end - 1).label, 'Closing today'))
test('at cutoff', () => assert.equal(state(base, end).active, false))
test('after cutoff', () => assert.equal(state(base, end + 1).active, false))
test('manual override', () => assert.equal(state({ ...base, status: 'closed' }, now).active, false))
test('DST transition', () =>
  assert.equal(
    cutoff({ ...base, deadline: '2026-03-08', deadlineTimezone: 'America/New_York' }),
    Date.parse('2026-03-09T04:00Z'),
  ))
test('timestamp', () => assert.equal(cutoff({ ...base, deadline: '2026-12-29T18:30:00Z' }), end))
test('valid', () => assert.equal(validate(examples, employer, now).length, 15))
for (const k of ['slug', 'id', 'reqId', 'applyUrl'])
  test('duplicate ' + k, () =>
    assert.throws(
      () =>
        validate(
          [base, { ...examples[1], [k]: base[k] + (k === 'applyUrl' ? '?utm_source=x' : '') }],
          employer,
          now,
        ),
      /duplicate/,
    ),
  )
for (const [key, value] of [
  ['deadline', null],
  ['deadline', '2026-02-30'],
  ['salaryMin', 90000],
  ['experienceMax', -1],
  ['applyUrl', null],
  ...[
    'http://careers.example.com/Testwork/r',
    'https://careers.example.com.attacker.org/Testwork/r',
    'https://careers.example.com/Other/r',
    'https://evil@careers.example.com/Testwork/r',
  ].map((v) => ['applyUrl', v]),
])
  test(key + ' ' + value, () =>
    assert.throws(() => validate([{ ...base, [key]: value }], employer, now)),
  )
test('imports', () => {
  assert.throws(() => parseKeys([1], new Set()))
  assert.deepEqual(parseKeys(['a', 'a', 'b'], new Set(['a'])), ['a'])
})
test('csv safety', () => assert.equal(simple('csv', '[{"x":"=1+2"}]'), '"x"\r\n"\'=1+2"'))
test('wrong csv', () => assert.throws(() => simple('csv', '{}')))
test('json', () => assert.equal(simple('json', '[1]'), '[\n  1\n]'))
for (const key of ['base64', 'url'])
  test(key, () => assert.equal(simple(key, simple(key, 'హలో!'), true), 'హలో!'))
test('epoch', () => assert.match(simple('timestamp', '0'), /1970/))
test('color', () => assert.equal(simple('color', 'rgb(1, 2, 3)'), '#010203'))
test('grapheme', () => assert.match(simple('count', '👨‍👩‍👦'), /1 characters/))
test('match', () => assert.match(analyze('Python', 'Python SQL'), /50%/))
test('empty', () => assert.throws(() => analyze('A', '')))

test('search every supported field case-insensitively', () => {
  for (const term of [
    'software engineering',
    'platform',
    'demo',
    '2026',
    'fresher',
    'apprenticeship',
    'full-time',
    'hybrid',
    'hyderabad',
    'b.tech',
    'python',
    'docker',
    'testwork labs',
  ]) {
    assert.deepEqual(
      select([base], 'jobs', new URLSearchParams({ q: term.toUpperCase() }), now),
      [base],
      term,
    )
  }
  assert.equal(select([base], 'jobs', new URLSearchParams({ q: 'nonsense' }), now).length, 0)
})
test('salary ordering and unknown/incompatible pay', () => {
  const lower = { ...base, slug: 'low', salaryMin: 100, salaryMax: 200 }
  const unknown = { ...base, slug: 'unknown', salaryMin: null, salaryMax: null }
  const incompatible = {
    ...base,
    slug: 'year',
    compensationPeriod: 'year',
    salaryMin: 100000,
    salaryMax: 200000,
  }
  assert.deepEqual(
    select([lower, unknown, base, incompatible], 'jobs', new URLSearchParams('sort=pay'), now),
    [base, lower, unknown, incompatible],
  )
})
test('route presets and manual closure archive', () => {
  for (const route of ['jobs', 'freshers', 'off-campus', 'closing-soon'])
    assert.equal(select([base], route, new URLSearchParams(), now).length, 1, route)
  for (const route of ['experienced', 'internships', 'remote', 'expired'])
    assert.equal(select([base], route, new URLSearchParams(), now).length, 0, route)
  assert.equal(select([{ ...base, status: 'closed' }], 'expired', new URLSearchParams(), now).length, 1)
})
test('exact cutoff across New York DST boundary', () => {
  const job = {
    ...base,
    addedOn: '2026-03-01T00:00:00Z',
    deadline: '2026-03-08',
    deadlineTimezone: 'America/New_York',
  }
  const midnight = Date.parse('2026-03-09T04:00:00Z')
  assert.equal(state(job, midnight - 1).active, true)
  assert.equal(state(job, midnight).active, false)
  assert.equal(state(job, midnight + 1).active, false)
})
