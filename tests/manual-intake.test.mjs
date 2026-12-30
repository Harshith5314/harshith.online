import test from 'node:test'
import assert from 'node:assert/strict'
import { createProcessor } from '../scripts/intake/bot.ts'

const NOW = Date.parse('2026-12-30T10:00:00+05:30')
const OWNER = '42'
const BOT_ID = 99
const SECRET = 's'.repeat(32)

function harness(employers = {}, jobs = []) {
  let data = { jobs: structuredClone(jobs), employers: structuredClone(employers), pending: [] }
  const sent = []
  const saved = []
  const store = {
    load: () => structuredClone(data),
    async save(next, reason) {
      data = structuredClone(next)
      saved.push({ next, reason })
    },
  }
  const telegram = {
    async send(text) { sent.push(text) },
    async answer() {},
    async clear() {},
    async updates() { return [] },
    async botId() { return BOT_ID },
  }
  const process = createProcessor({
    telegram,
    owner: OWNER,
    botId: BOT_ID,
    signingSecret: SECRET,
    store,
    reader: async () => { throw Error('should-not-fetch') },
    clock: () => NOW,
    siteUrl: 'https://harshith-online.pages.dev',
  })
  const msg = (text, fromId = Number(OWNER)) => process({
    update_id: 1,
    message: {
      message_id: 1,
      date: Math.floor(NOW / 1000),
      chat: { id: fromId, type: 'private' },
      from: { id: fromId, is_bot: false },
      text,
    },
  })
  return { msg, sent, saved, getData: () => data }
}

const employers = {
  amazon: { company: 'Amazon', prefix: 'https://www.amazon.jobs/en/jobs/' },
}

test('/manual publishes valid trusted-employer job with optional fields and undisclosed deadline', async () => {
  const h = harness(employers)
  await h.msg('/manual Amazon | SDE Intern | Bengaluru, Hyderabad | https://www.amazon.jobs/en/jobs/10627794/sde-intern?ref=whatsapp | 10627794 | none | Paid 6-month SDE internship.')
  assert.equal(h.saved.length, 1)
  const job = h.getData().jobs[0]
  assert.equal(job.company, 'Amazon')
  assert.equal(job.reqId, '10627794')
  assert.deepEqual(job.locations, ['Bengaluru', 'Hyderabad'])
  assert.equal(job.deadline, null)
  assert.equal(job.verifiedOn, '2026-12-30')
  assert.equal(job.applyUrl, 'https://www.amazon.jobs/en/jobs/10627794/sde-intern')
  assert.match(h.sent[0], /Manual verified job saved/)
  assert.match(h.sent[0], /https:\/\/harshith-online\.pages\.dev\/jobs\//)
})

test('/manual enforces trusted employer, duplicate check, company match, and valid deadline', async () => {
  const h = harness(employers)
  // Untrusted employer
  await h.msg('/manual Zycus | Engineer | Mumbai | https://zycus.sensehq.com/careers/jobs/57729')
  assert.equal(h.saved.length, 0)
  assert.match(h.sent.at(-1), /not trusted/)

  // Company mismatch
  await h.msg('/manual WrongCo | SDE Intern | Bengaluru | https://www.amazon.jobs/en/jobs/10627794/sde-intern')
  assert.equal(h.saved.length, 0)
  assert.match(h.sent.at(-1), /\/manual company/)

  // Malformed deadline
  await h.msg('/manual Amazon | SDE Intern | Bengaluru | https://www.amazon.jobs/en/jobs/10627794/sde-intern | 10627794 | 2026-02-30')
  assert.equal(h.saved.length, 0)
  assert.match(h.sent.at(-1), /could not be reliably interpreted/)

  // Expired deadline
  await h.msg('/manual Amazon | SDE Intern | Bengaluru | https://www.amazon.jobs/en/jobs/10627794/sde-intern | 10627794 | 2026-12-29')
  assert.equal(h.saved.length, 0)
  assert.match(h.sent.at(-1), /closed or expired/)

  // Valid publish then duplicate rejection
  await h.msg('/manual Amazon | SDE Intern | Bengaluru | https://www.amazon.jobs/en/jobs/10627794/sde-intern | 10627794 | 2027-01-15')
  assert.equal(h.saved.length, 1)
  await h.msg('/manual Amazon | SDE Intern | Bengaluru | https://www.amazon.jobs/en/jobs/10627794/sde-intern | 10627794 | 2027-01-15')
  assert.equal(h.saved.length, 1)
  assert.match(h.sent.at(-1), /already listed/)
})

test('/manual ignores non-owner messages', async () => {
  const h = harness(employers)
  await h.msg('/manual Amazon | SDE Intern | Bengaluru | https://www.amazon.jobs/en/jobs/10627794/sde-intern', 999)
  assert.equal(h.saved.length, 0)
  assert.equal(h.sent.length, 0)
})
