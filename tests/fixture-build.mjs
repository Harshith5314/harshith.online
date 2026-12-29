import { examples, employer } from './fixtures/jobs.mjs'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
const dir = fs.mkdtempSync(path.resolve('.fixture-'))
try {
  for (const f of [
    'package.json',
    'config.mjs',
    'tsconfig.json',
    'astro.config.mjs',
    'src',
    'scripts',
    'public',
  ])
    fs.cpSync(f, path.join(dir, f), { recursive: true })
  fs.writeFileSync(dir + '/src/data/jobs.json', JSON.stringify(examples))
  fs.writeFileSync(dir + '/src/data/employers.json', JSON.stringify(employer))
  fs.writeFileSync(dir + '/src/data/pending-jobs.json', JSON.stringify([{ id: 'pending-only-983' }]))
  execFileSync(process.execPath, [path.resolve('node_modules/astro', JSON.parse(fs.readFileSync('node_modules/astro/package.json', 'utf8')).bin.astro), 'build'], {
    cwd: dir,
    stdio: 'inherit',
    env: { ...process.env, SITE_URL: 'https://example.org/harshith.online/' },
  })
  execFileSync(process.execPath, ['scripts/output.ts'], {
    cwd: dir,
    stdio: 'inherit',
    env: { ...process.env, TEST_ONLY: '1', SITE_URL: 'https://example.org/harshith.online/' },
  })
  fs.rmSync('artifacts/fixture', { recursive: true, force: true })
  fs.mkdirSync('artifacts', { recursive: true })
  fs.renameSync(dir + '/dist', 'artifacts/fixture')
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
