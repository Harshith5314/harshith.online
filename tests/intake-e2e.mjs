/** Isolated public lead -> official extraction -> actual Astro output -> mobile browser. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { discover } from '../scripts/intake/extract.ts'
import { Hold } from '../scripts/intake/network.ts'
import { day } from '../src/lib/time.ts'
import { serve, options } from './server.mjs'

const now = Date.now(),
  prefix = 'https://careers.example.com/Testwork/',
  official = prefix + 'intake-role',
  apply = official + '/apply',
  lead = 'https://lead.example.net/forwarded-job'
const employers = { testwork: { company: 'Testwork Labs', prefix } }
const post = {
  '@type': 'JobPosting',
  title: 'Cloud Developer Apprentice',
  identifier: { value: 'intake-test-781' },
  hiringOrganization: { name: 'Testwork Labs' },
  jobLocation: { address: { addressLocality: 'Hyderabad', addressCountry: 'IN' } },
  validThrough: day(now + 6 * 86400000),
  datePosted: day(now),
  employmentType: 'FULL_TIME',
  skills: 'Python, SQL',
  educationRequirements: { credentialCategory: 'B.Tech' },
  description: '<p>Eligible batches: 2026</p><p>Experience: 0 years</p><p>Work mode: Hybrid</p>',
  url: official,
}
const html = (body) =>
  '<html><head><script type="application/ld+json">' +
  JSON.stringify(post) +
  '</script></head><body><h1>' +
  post.title +
  '</h1>' +
  body +
  '</body></html>'
const pages = {
  [lead]: '<article><a href="' + official + '">Apply here</a></article>',
  [official]: html('<a href="' + apply + '">Apply now</a>'),
  [apply]: html(
    '<form><label>Email <input type="email"></label><label>Resume <input type="file"></label><button>Submit application</button></form>',
  ),
}
const { jobs } = await discover(
  [lead],
  employers,
  async (u) => {
    if (!pages[u]) throw new Hold('fixture-not-found')
    return { url: u, status: 200, body: pages[u], contentType: 'text/html' }
  },
  now,
)
assert.equal(jobs.length, 1)
const dir = fs.mkdtempSync(path.resolve('.fixture-intake-'))
let server, browser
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
  for (const [n, v] of Object.entries({ jobs, employers, 'pending-jobs': [{ id: 'pending-only-983' }] }))
    fs.writeFileSync(path.join(dir, 'src/data/' + n + '.json'), JSON.stringify(v))
  const env = {
    ...process.env,
    ASTRO_TELEMETRY_DISABLED: '1',
    TEST_ONLY: '1',
    SITE_URL: 'https://example.org/harshith.online/',
  }
  for (const cmd of [
    ['scripts/validate.ts'],
    [path.resolve('node_modules/astro/astro.js'), 'build'],
    ['scripts/output.ts'],
  ])
    execFileSync(process.execPath, cmd, { cwd: dir, env, stdio: 'inherit' })
  server = await serve(path.join(dir, 'dist'), '/harshith.online/')
  browser = await chromium.launch({ ...options, timeout: 120000 })
  const p = await browser.newPage({ viewport: { width: 360, height: 844 }, colorScheme: 'dark' })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(server.url + '?experience=fresher&batch=2026&location=Hyderabad&q=Python')
  assert.equal(await p.locator('.job:visible').count(), 1)
  assert.match(await p.locator('.job:visible h2').textContent(), /Cloud Developer Apprentice/)
  assert.equal(await p.locator('[data-apply]').first().getAttribute('href'), apply)
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  fs.mkdirSync('artifacts/intake', { recursive: true })
  await p.screenshot({ path: 'artifacts/intake/mobile-filtered-job.png', fullPage: true })
  await p.locator('.job:visible [data-save]').click()
  await p.goto(server.url + 'saved/')
  assert.equal(await p.locator('.job:visible').count(), 1)
  await p.goto(server.url + '?batch=2025')
  assert.equal(await p.locator('.job:visible').count(), 0)
  await p.goto(server.url + 'jobs/' + jobs[0].slug + '/')
  assert.match(await p.locator('h1').textContent(), /Cloud Developer Apprentice/)
  assert.equal(await p.locator('[data-apply]').first().getAttribute('href'), apply)
  assert.match(await p.locator('main').textContent(), /2026/)
  fs.mkdirSync('artifacts/intake', { recursive: true })
  await p.screenshot({ path: 'artifacts/intake/mobile-detail.png', fullPage: true })
  assert.deepEqual(errors, [])
  console.log(
    'PASS extracted job rendered, filtered, saved, and linked correctly in mobile nested static build',
  )
} finally {
  await browser?.close()
  server?.close()
  fs.rmSync(dir, { recursive: true, force: true })
}
