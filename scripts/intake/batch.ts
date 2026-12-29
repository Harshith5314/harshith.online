import type { Store, Telegram, Update } from './bot.ts'

export const BATCH_SUBJECT = 'Publish hourly job intake batch'
export const PUBLICATION_HOURS_IST = [0, 8, 9, 11, 12, 13, 15, 17, 18, 19, 20, 21, 22, 23] as const
export const DAILY_CAP = 14
export const MONTHLY_CAP = 434
const ist = (ms: number) => new Date(ms + 330 * 60_000).toISOString()
export function quota(now: number, history: { time: number; subject: string }[], allowOutsideHours = false) {
  const stamp = ist(now),
    hour = Number(stamp.slice(11, 13))
  const commits = history.filter((c) => c.subject === BATCH_SUBJECT).map((c) => ist(c.time))
  if (!allowOutsideHours && !PUBLICATION_HOURS_IST.some((slot) => slot === hour)) return 'outside-publication-hours'
  if (commits.some((s) => s.slice(0, 13) === stamp.slice(0, 13))) return 'hourly-build-limit'
  if (commits.filter((s) => s.slice(0, 10) === stamp.slice(0, 10)).length >= DAILY_CAP)
    return 'daily-build-limit'
  if (commits.filter((s) => s.slice(0, 7) === stamp.slice(0, 7)).length >= MONTHLY_CAP)
    return 'monthly-build-limit'
  // Reserve 66 builds even in a 31-day month for code updates/retries.
  // Count all known main commits conservatively; manual dashboard builds are not visible here.
  if (history.filter((c) => ist(c.time).slice(0, 7) === stamp.slice(0, 7)).length >= 470)
    return 'repository-build-budget'
  return null
}

// Mutations are staged, so later updates see earlier approvals and duplicate checks apply
// across the entire batch. Telegram keeps updates until successful flush + acknowledgement.
export function createBatch(store: Store, telegram: Telegram) {
  let data = store.load(),
    dirty = false
  const messages: (() => Promise<void>)[] = []
  const staged: Store = {
    load: () => structuredClone(data),
    async save(next) {
      data = structuredClone(next)
      dirty = true
    },
  }
  const buffered: Telegram = {
    ...telegram,
    async send(text, keyboard) {
      messages.push(() => telegram.send(text, keyboard))
    },
    async clear(id) {
      messages.push(() => telegram.clear(id).catch(() => {}))
    },
  }
  return {
    store: staged,
    telegram: buffered,
    afterCommit(task: () => Promise<void>) { messages.push(task) },
    async flush() {
      if (dirty) await store.save(data, BATCH_SUBJECT)
      for (const message of messages) await message()
    },
  }
}

export async function runBatch(
  telegram: Telegram,
  process: (u: Update) => Promise<void>,
  flush: () => Promise<void>,
) {
  const updates = (await telegram.updates(undefined, 20))
    .filter((u) => Number.isSafeInteger(u.update_id) && u.update_id >= 0)
    .sort((a, b) => a.update_id - b.update_id)
  // No offset advancement before successful validation, push and outgoing messages.
  for (const u of updates) await process(u)
  await flush()
  if (updates.length) {
    if (telegram.acknowledge) await telegram.acknowledge(updates.map(u => u.update_id))
    else await telegram.updates(updates[updates.length - 1].update_id + 1, 1)
  }
}
