import { createReader, Hold } from './network.ts'
import { createTelegram, createProcessor, poll, recheck } from './bot.ts'
import { createStore } from './store.ts'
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
  const telegram = createTelegram(token, owner)
  const store = createStore(process.cwd()),
    reader = createReader()
  validateRegistry(store.load().employers)
  await poll(
    telegram,
    createProcessor({
      telegram,
      owner,
      botId: await telegram.botId(),
      signingSecret: token,
      store,
      reader,
    }),
  )
  if (process.env.JOB_BOT_RECHECK === 'true') await recheck(store, reader, telegram)
  console.log('Job intake poll completed. No raw messages or secrets retained.')
}
main().catch((e) => {
  console.error('Job intake stopped: ' + (e instanceof Hold ? e.code : 'unexpected-error'))
  process.exitCode = 1
})
