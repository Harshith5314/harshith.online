import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { Hold } from './network.ts'
import { validateRegistry } from './extract.ts'
import { validate } from '../../src/lib/schema.ts'
import type { Data, Store } from './bot.ts'
import { quota } from './batch.ts'

const paths = ['src/data/jobs.json', 'src/data/employers.json', 'src/data/pending-jobs.json']
const run = (cmd: string, args: string[], cwd: string) => {
  const env = { ...process.env }
  delete env.TELEGRAM_BOT_TOKEN
  delete env.TELEGRAM_OWNER_ID
  delete env.JOB_QUEUE_SECRET
  if (cmd === 'npm' && process.env.npm_execpath) {
    args = [process.env.npm_execpath, ...args]
    cmd = process.execPath
  }
  return execFileSync(cmd, args, {
    cwd,
    env,
    stdio: 'pipe',
    encoding: 'utf8',
    timeout: 240000,
    maxBuffer: 2 * 1024 * 1024,
  }).trim()
}
export function publicationQuota(root: string, now = Date.now(), allowOutsideHours = false) {
  const lines = run('git', ['log', '--format=%ct%x09%s', 'HEAD'], resolve(root))
  const history = lines
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const split = line.indexOf('\t')
      const time = Number(line.slice(0, split)) * 1000
      if (split < 0 || !Number.isFinite(time)) throw new Hold('invalid-quota-history')
      return { time, subject: line.slice(split + 1) }
    })
  return quota(now, history, allowOutsideHours)
}
export function createStore(root: string, enforceQuota = false, allowOutsideHours = false): Store {
  const cwd = resolve(root)
  const read = (p: string) => fs.readFileSync(resolve(cwd, p), 'utf8')
  const load = (): Data => ({
    jobs: JSON.parse(read(paths[0])),
    employers: JSON.parse(read(paths[1])),
    pending: JSON.parse(read(paths[2])),
  })
  function check() {
    if (
      process.env.GITHUB_ACTIONS !== 'true' ||
      process.env.GITHUB_REF_NAME !== 'main' ||
      process.env.JOB_BOT_ENABLED !== 'true' ||
      !['schedule', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME || '')
    )
      throw new Hold('publishing-not-authorized')
    if (
      run('git', ['branch', '--show-current'], cwd) !== 'main' ||
      run('git', ['status', '--porcelain'], cwd)
    )
      throw new Hold('publish-conflict')
  }
  return {
    load,
    async save(next, reason) {
      check()
      validateRegistry(next.employers)
      validate(next.jobs, next.employers)
      const old = paths.map(read)
      const values = [next.jobs, next.employers, next.pending].map(
        (v) => JSON.stringify(v, null, 2) + '\n',
      )
      if (values.every((v, i) => v === old[i])) return
      try {
        paths.forEach((p, i) => fs.writeFileSync(resolve(cwd, p), values[i]))
        for (const args of [['run', 'check-jobs'], ['test'], ['run', 'check'], ['run', 'build']])
          run('npm', args, cwd)
      } catch {
        paths.forEach((p, i) => fs.writeFileSync(resolve(cwd, p), old[i]))
        throw new Hold('publish-gate-failed')
      }
      if (enforceQuota) {
        const limit = publicationQuota(cwd, Date.now(), allowOutsideHours)
        if (limit) {
          paths.forEach((p, i) => fs.writeFileSync(resolve(cwd, p), old[i]))
          throw new Hold(limit)
        }
      }
      // A push failure halts the run; next run checks out the latest remote state. Never force-push.
      try {
        run('git', ['add', ...paths], cwd)
        run('git', ['commit', '-m', reason], cwd)
        run('git', ['push', 'origin', 'HEAD:refs/heads/main'], cwd)
      } catch {
        throw new Hold('publish-conflict')
      }
    },
  }
}
