import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { serve, options } from './server.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const dest = 'artifacts/screens'
fs.mkdirSync(dest, { recursive: true })
const fixture = process.argv.includes('--fixture')
if (fixture && !fs.existsSync('artifacts/fixture'))
  execFileSync(process.execPath, ['tests/fixture-build.mjs'], { stdio: 'inherit' })
const server = await serve(fixture ? 'artifacts/fixture' : 'dist', fixture ? '/harshith.online/' : '/')
const b = await chromium.launch({ ...options, timeout: 150000 })
const page = await b.newPage({ colorScheme: 'dark', viewport: { width: 1366, height: 900 } })
page.setDefaultTimeout(45000)
const failures = []
const log = (...args) => console.log(new Date().toISOString(), ...args)
page.on('pageerror', (e) => failures.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('404')) failures.push(m.text().slice(0, 230))
})
page.on('request', (r) => {
  if (/^https?:/.test(r.url()) && !r.url().startsWith(server.url))
    failures.push('unexpected request ' + r.url())
})
async function test(name, fn) {
  try {
    await fn()
    log('PASS', name)
  } catch (e) {
    failures.push(name + ': ' + e.message)
    log('FAIL', name, e.message.slice(0, 350))
  }
}
const go = async (p) => {
  const res = await page.goto(server.url + p, { waitUntil: 'load' })
  assert.equal(res.status(), 200)
  assert.ok(res.headers()['content-security-policy'])
  assert.equal((await page.locator('h1').count()) > 0, true)
}
const click = (s) => page.locator(s).first().click({ timeout: 10000 })
const width = (w) => page.setViewportSize({ width: w, height: w < 600 ? 844 : 940 })
async function screens(name) {
  for (const w of [1366, 360, 320, 390, 430, 768, 1024, 1440, 1920]) {
    await width(w)
    const errors = await page.evaluate(() => {
      const r = []
      if (document.documentElement.scrollWidth > innerWidth) r.push('page overflow')
      for (const e of document.querySelectorAll('h1,h2,h3,button,a,summary'))
        if (e.offsetWidth && e.clientWidth && e.scrollWidth > e.clientWidth + 3)
          r.push(e.outerHTML.slice(0, 65))
      return r
    })
    if (errors.length) failures.push(name + ' ' + w + ': ' + errors.join(','))
    if ([1366, 360].includes(w))
      await page.screenshot({ path: dest + '/' + name + '-' + w + '.png', timeout: 60000 })
  }
  await width(360)
}
async function axe(tag) {
  await page.evaluate(fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8'))
  const issues = await page.evaluate(async () =>
    (
      await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
    ).violations.map((i) => [i.id, i.nodes.slice(0, 3).map((n) => n.target)]),
  )
  log('axe', tag, JSON.stringify(issues))
  if (issues.length) failures.push(tag + ' axe ' + JSON.stringify(issues))
}
try {
  if (fixture) {
    await page.clock.setFixedTime(new Date('2026-12-27T10:00Z'))
    await test('nested fixture board', async () => {
      await go('')
      await screens('fixture-board')
      assert.equal(await page.locator('.job:visible').count(), 12)
      await click('#more')
      assert.equal(await page.locator('.job:visible').count(), 15)
      await go('?experience=fresher&batch=2026')
      assert.equal(await page.locator('.job:visible').count(), 1)
      await click('[data-dialog=facets]')
      await click('input[value=Remote]')
      await click('.done')
      assert.equal(await page.locator('.job:visible').count(), 0)
      await page.goBack()
      assert.equal(await page.locator('.job:visible').count(), 1)
      await click('[type=reset]')
      await page.waitForFunction(() => !location.search)
      await page.fill('[name=q]', 'software')
      await page.waitForFunction(() => location.search.includes('software'))
      await click('.job:visible .save')
      await go('saved/')
      assert.equal(await page.locator('.job:visible').count(), 1)
    })
    await test('detail and exact expiry', async () => {
      await go('jobs/example-role/')
      await screens('fixture-detail')
      assert.match(
        await page.locator('[data-apply]').first().getAttribute('href'),
        /^https:\/\/careers.example.com\//,
      )
      await page.clock.setFixedTime(new Date('2026-12-29T18:29:59Z'))
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      assert.equal(await page.locator('[data-countdown]').first().textContent(), 'Closing today')
      await page.clock.setFixedTime(new Date('2026-12-29T18:30:00Z'))
      await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
      assert.equal(await page.locator('[data-apply][href]').count(), 0)
      await go('jobs/expired/')
      assert.equal(await page.locator('.job:visible').count(), 12)
      await go('jobs/')
      assert.equal(await page.locator('.job:visible').count(), 0)
      await go('saved/')
      assert.equal(await page.locator('[data-apply][href]').count(), 0)
    })
  } else {
    for (const [path, name] of [
      ['', 'home'],
      ['jobs/', 'board-alias'],
      ['jobs/freshers/', 'freshers'],
      ['saved/', 'saved'],
    ])
      await test(name, async () => {
        await go(path)
        await screens(name)
        await axe(name)
      })
    await test('jobs-only navigation, empty search and theme', async () => {
      await width(360)
      await go('')
      assert.deepEqual(
        await page
          .locator('header nav a')
          .allTextContents()
          .then((x) => x.map((v) => v.trim().replace(/\s+/g, ' '))),
        ['Jobs', 'Saved0'],
      )
      assert.match(await page.locator('h1').textContent(), /Find your next job/)
      assert.equal(
        await page
          .locator('a[href*="/resources/"],a[href*="/tools/"],a[href*="/learn/"],a[href*="/news/"]')
          .count(),
        0,
      )
      for (const path of ['resources/', 'tools/', 'learn/', 'news/'])
        assert.equal((await page.goto(server.url + path)).status(), 404)
      await go('')
      await page.fill('[name=q]', 'nonsense-unmatched-xyz')
      await page.waitForFunction(() => location.search.includes('nonsense-unmatched-xyz'))
      assert.equal(await page.locator('#emptyTitle').textContent(), 'No matching jobs')
      await click('#reset')
      await page.waitForFunction(() => !location.search)
      assert.equal(await page.locator('#emptyTitle').textContent(), 'No verified openings yet')
      await click('[data-dialog=facets]')
      assert.ok(await page.isVisible('#facets'))
      await page.keyboard.press('Escape')
      assert.ok(await page.locator('[data-dialog=facets]').evaluate((e) => e === document.activeElement))
      await click('#theme')
      await click('#theme')
      await page.reload()
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
      await axe('light')
      await click('#theme')
      await click('.more-categories summary')
      for (const w of [320, 360, 390, 430, 680, 768, 1366]) {
        await width(w)
        assert.ok(
          await page.locator('.category-menu').evaluate((el) => {
            const r = el.getBoundingClientRect()
            return (
              r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth
            )
          }),
          'category menu viewport ' + w,
        )
      }
      await width(360)
      await click('.category-menu a[href*="remote"]')
      assert.match(await page.locator('h1').textContent(), /Remote jobs/)
    })
    await test('404 and keyboard zoom', async () => {
      assert.equal((await page.goto(server.url + 'missing/')).status(), 404)
      await click('main .btn')
      assert.match(await page.locator('h1').textContent(), /Find your next job/)
      await width(640)
      await page.evaluate(() => (document.body.style.zoom = '200%'))
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    })
  }
  await test('PWA fallback', async () => {
    await go('')
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    server.disconnect(true)
    await page.goto(server.url + 'jobs/')
    assert.equal(await page.title(), 'Offline')
    server.disconnect(false)
    await go('jobs/')
  })
} finally {
  fs.writeFileSync(
    'artifacts/' + (fixture ? 'nested' : 'root') + '-failures.json',
    JSON.stringify(failures, null, 2),
  )
  await b.close()
  server.close()
}
if (failures.length) {
  console.error(failures)
  process.exitCode = 1
} else log('ALL PASS')
