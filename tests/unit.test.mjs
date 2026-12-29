import test from 'node:test'
import assert from 'node:assert/strict'
import { validate } from '../src/lib/schema.ts'
import { select } from '../src/lib/filter.ts'
import { state, cutoff } from '../src/lib/time.ts'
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

test('job board route name cannot be reused as a slug', () =>
  assert.throws(() => validate([{ ...base, slug: 'jobs' }], employer, now), /Reserved route/))

test('undisclosed deadline is valid, open while fresh and never closing-soon', () => {
  const job = { ...base, deadline: null, deadlineTimezone: null }
  assert.equal(validate([job], employer, now)[0].deadline, null)
  assert.equal(state(job, now).label, 'Open · Deadline not disclosed')
  assert.equal(state(job, now).active, true)
  assert.equal(state(job, now).soon, false)
  assert.equal(cutoff(job), Infinity)
})
test('seven IST calendar days disables apply without marking a job closed', () => {
  const job = { ...base, deadline: null, deadlineTimezone: null }
  const review = Date.parse('2027-01-01T18:30:00Z')
  assert.equal(state(job, review - 1).active, true)
  assert.equal(state(job, review).active, false)
  assert.equal(state(job, review).stale, true)
  assert.equal(state(job, review).closed, false)
  assert.equal(state(job, review).label, 'Needs re-verification')
  assert.equal(state({ ...job, verifiedOn: '2027-01-02' }, review).active, true)
  assert.equal(state({ ...job, deadline: '2027-01-10' }, review).stale, true)
  assert.equal(state({ ...job, status: 'closed' }, review).closed, true)
  assert.equal(state({ ...base }, review).label, 'Closed')
  assert.equal(select([job], 'expired', new URLSearchParams(), review).length, 0)
})
