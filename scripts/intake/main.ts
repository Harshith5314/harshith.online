import { createReader, Hold } from './network.ts'
import { createBrowserReader } from './browser.ts'
import { createTelegram, createProcessor, recheck } from './bot.ts'
import { createBatch, runBatch } from './batch.ts'
import { createStore, publicationQuota } from './store.ts'
import { createPublicationNotifier, hasLiveJob } from './publish.ts'
import { queueTelegram } from './queue.mjs'
import { validateRegistry } from './extract.ts'

async function main() {
  if (
    process.env.GITHUB_ACTIONS !== 'true' ||
    process.env.GITHUB_REF_NAME !== 'main' ||
    process.env.JOB_BOT_ENABLED !== 'true' ||
    !['schedule', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME || '')
  )
    throw new Hold('automation-disabled-or-not-on-main')
  const token = process.env.TELEGRAM_BOT_TOKEN || '',
    owner = process.env.TELEGRAM_OWNER_ID || ''
  const siteUrl = process.env.SITE_URL || ''
  let site: URL
  try {
    site = new URL(siteUrl)
  } catch {
    throw new Hold('missing-site-url')
  }
  if (
    site.protocol !== 'https:' ||
    site.username ||
    site.password ||
    site.search ||
    site.hash ||
    site.port
  )
    throw new Hold('invalid-site-url')
  const telegram = queueTelegram(createTelegram(token, owner), process.env.JOB_QUEUE_URL || '', process.env.JOB_QUEUE_SECRET || '')
  const testNow = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' && process.env.JOB_BOT_TEST_NOW === 'true'
  const limit = publicationQuota(process.cwd(), Date.now(), testNow)
  if (limit) {
    console.log('Job intake deferred: ' + limit)
    if (testNow) await telegram.send('Test run deferred by publication guard: ' + limit + '. Your update remains queued. Try the next eligible hour.')
    return
  }
  const store = createStore(process.cwd(), true, testNow),
    reader = createBrowserReader(createReader())
  validateRegistry(store.load().employers)
  const batch = createBatch(store, telegram)
  try {
    await runBatch(
      telegram,
      createProcessor({
        telegram: batch.telegram,
        owner,
        botId: await telegram.botId(),
        signingSecret: token,
        store: batch.store,
        reader,
        siteUrl,
        checkLive: hasLiveJob,
        onPublished: createPublicationNotifier(telegram),
        afterCommit: batch.afterCommit,
      }),
      async () => {
        if (process.env.JOB_BOT_RECHECK === 'true') await recheck(batch.store, reader, batch.telegram)
        await batch.flush()
      },
    )
  } catch (e) {
    await telegram
      .send(
        'Batch stopped; no success is assumed. Unacknowledged updates will retry on the next eligible run. Check GitHub Actions.',
      )
      .catch(() => {})
    throw e
  }
  console.log('Job intake poll completed. No raw messages or secrets retained.')
}
main().catch((e) => {
  console.error('Job intake stopped: ' + (e instanceof Hold ? e.code : 'unexpected-error'))
  process.exitCode = 1
})
