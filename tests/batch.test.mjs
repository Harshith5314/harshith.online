import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BATCH_SUBJECT, quota, createBatch, runBatch, PUBLICATION_HOURS_IST } from '../scripts/intake/batch.ts'
const stamp = (s) => Date.parse(s)
const event = (s, subject = BATCH_SUBJECT) => ({ time: stamp(s), subject })
test('IST custom schedule permits exactly the fourteen selected hours and blocks all others', () => {
  const selected = [0, 8, 9, 11, 12, 13, 15, 17, 18, 19, 20, 21, 22, 23]
  assert.deepEqual([...PUBLICATION_HOURS_IST], selected)
  for (let hour = 0; hour < 24; hour++) {
    const time = stamp('2026-12-28T00:00:00+05:30') + hour * 3600000
    assert.equal(quota(time, []), selected.includes(hour) ? null : 'outside-publication-hours')
    assert.equal(quota(time + 59 * 60000, []), selected.includes(hour) ? null : 'outside-publication-hours')
  }
})
test('workflow UTC cron matches all selected IST slots and rechecks at 08:00', () => {
  const workflow = readFileSync(new URL('../.github/workflows/job-intake.yml', import.meta.url), 'utf8')
  const crons = [...workflow.matchAll(/- cron: '([^']+)'/g)].map((match) => match[1])
  const actual = crons.flatMap((cron) => {
    const [minute, hours, ...rest] = cron.split(' ')
    assert.equal(minute, '30')
    assert.deepEqual(rest, ['*', '*', '*'])
    return hours.split(',').flatMap((part) => {
      const [first, last = first] = part.split('-').map(Number)
      return Array.from({ length: last - first + 1 }, (_, i) => (first + i + 6) % 24)
    })
  }).sort((a, b) => a - b)
  assert.deepEqual(actual, [...PUBLICATION_HOURS_IST])
  assert.equal((workflow.match(/github\.event\.schedule == '30 2 \* \* \*'/g) || []).length, 2)
})
test('midnight slot belongs to the next IST calendar day and month', () => {
  const history = [event('2026-12-31T17:30:00Z')]
  assert.equal(quota(stamp('2026-12-31T18:30:00Z'), history), null)
  history.push(event('2026-12-31T18:30:00Z'))
  assert.equal(quota(stamp('2026-12-31T18:45:00Z'), history), 'hourly-build-limit')
  assert.equal(quota(stamp('2026-12-31T19:30:00Z'), history), 'outside-publication-hours')
})
test('manual retries cannot use a second publication in an IST slot', () => {
  const h = [event('2026-12-28T02:37:00Z')]
  assert.equal(quota(stamp('2026-12-28T03:00:00Z'), h), 'hourly-build-limit')
  assert.equal(quota(stamp('2026-12-28T03:37:00Z'), h), null)
})
test('daily cap blocks further publications and resets the next IST day', () => {
  const h = Array.from({ length: 14 }, () => event('2026-12-28T02:37:00Z'))
  assert.equal(quota(stamp('2026-12-28T12:37:00Z'), h), 'daily-build-limit')
  assert.equal(quota(stamp('2026-12-29T02:37:00Z'), h), null)
})
test('monthly cap and conservative repository commit reserve fail closed', () => {
  const h = Array.from({ length: 434 }, () => event('2026-12-01T02:37:00Z'))
  assert.equal(quota(stamp('2026-12-28T12:37:00Z'), h), 'monthly-build-limit')
  assert.equal(quota(stamp('2027-01-01T02:37:00Z'), h), null)
  const manual = Array.from({ length: 470 }, () => event('2026-12-01T02:37:00Z', 'code change'))
  assert.equal(quota(stamp('2026-12-28T12:37:00Z'), manual), 'repository-build-budget')
})
function fixture(fail = false) {
  const order = [],
    commits = [],
    data = { jobs: [], employers: {}, pending: [] }
  const store = {
    load: () => structuredClone(data),
    async save(next, why) {
      order.push('save')
      if (fail) throw Error('push failed')
      commits.push({ next, why })
    },
  }
  const telegram = {
    async updates(offset) {
      order.push(offset === undefined ? 'read' : `ack:${offset}`)
      return offset === undefined ? [{ update_id: 3 }, { update_id: 1 }, { update_id: 2 }] : []
    },
    async send(text) {
      order.push(text)
    },
    async clear(id) {
      order.push(`clear:${id}`)
    },
  }
  return { order, commits, store, telegram }
}
test('three updates stage changes and dedupe against staging, one push and notifications then ack', async () => {
  const f = fixture(),
    b = createBatch(f.store, f.telegram)
  await runBatch(
    f.telegram,
    async (u) => {
      const d = b.store.load(),
        id = u.update_id === 3 ? 1 : u.update_id
      if (d.jobs.some((j) => j.id === id)) {
        await b.telegram.send('duplicate')
        return
      }
      await b.store.save({ ...d, jobs: [...d.jobs, { id }] }, 'approval')
      await b.telegram.send('approved:' + id)
    },
    b.flush,
  )
  assert.equal(f.commits.length, 1)
  assert.equal(f.commits[0].why, BATCH_SUBJECT)
  assert.deepEqual(f.commits[0].next.jobs, [{ id: 1 }, { id: 2 }])
  assert.deepEqual(f.order, ['read', 'save', 'approved:1', 'approved:2', 'duplicate', 'ack:4'])
})
test('failed push sends no buffered confirmations and acknowledges nothing', async () => {
  const f = fixture(true),
    b = createBatch(f.store, f.telegram)
  await assert.rejects(
    runBatch(
      f.telegram,
      async () => {
        await b.store.save({ ...b.store.load(), jobs: [{ id: 1 }] }, 'approval')
        await b.telegram.send('approved')
      },
      b.flush,
    ),
    /push failed/,
  )
  assert.deepEqual(f.order, ['read', 'save'])
  assert.equal(f.commits.length, 0)
})
test('read-only batch requires no build', async () => {
  const f = fixture(),
    b = createBatch(f.store, f.telegram)
  await runBatch(f.telegram, async () => b.telegram.send('help'), b.flush)
  assert.equal(f.commits.length, 0)
  assert.deepEqual(f.order, ['read', 'help', 'help', 'help', 'ack:4'])
})
