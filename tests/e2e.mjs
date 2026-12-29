import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { serve, options } from './server.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { examples } from './fixtures/jobs.mjs'

execFileSync(process.execPath, ['tests/fixture-build.mjs'], { stdio: 'inherit' })
const server = await serve('artifacts/fixture', '/harshith.online/')
const browser = await chromium.launch({ ...options, timeout: 120000 })
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 844 }, colorScheme: 'dark' })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.clock.setFixedTime(new Date('2026-12-27T10:00:00Z'))
  for (const route of ['', 'jobs/', 'saved/', 'jobs/freshers/', 'jobs/expired/', 'rss.xml', 'jobs.xml', 'sitemap.xml']) {
    const response = await page.goto(server.url + route)
    assert.equal(response.status(), route ? 404 : 200, route)
    assert.equal(await page.locator('[data-job]').count(), 0)
    assert.equal(await page.locator('a[href*="/jobs/"]').count(), 0)
  }
  for (const job of examples) {
    await page.goto(server.url + 'jobs/' + job.slug + '/')
    assert.equal(await page.locator('[data-job]').count(), 1)
    assert.equal(await page.locator('h1').textContent(), job.role)
    assert.equal(await page.locator('[data-apply]').getAttribute('href'), job.applyUrl)
    const expected = 'https://example.org/harshith.online/jobs/' + job.slug + '/'
    assert.equal(await page.locator('[data-copy]').getAttribute('data-share'), expected)
    assert.equal(await page.locator('a[href^="https://wa.me/"]').getAttribute('href'), 'https://wa.me/?text=' + encodeURIComponent(expected))
    assert.equal(await page.locator('a[href*="/jobs/"]').count(), 0)
    assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /noindex/)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const html = await page.content()
    for (const other of examples.filter(j => j.id !== job.id)) assert.ok(!html.includes('/jobs/' + other.slug + '/'), other.slug)
  }
  await page.goto(server.url + 'jobs/' + examples[0].slug + '/')
  fs.mkdirSync('artifacts/individual', { recursive: true })
  await page.screenshot({ path: 'artifacts/individual/mobile.png', fullPage: true })
  await page.setViewportSize({width: 1366, height: 900})
  await page.screenshot({ path: 'artifacts/individual/desktop.png', fullPage: true })
  await page.evaluate(fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8'))
  const violations = await page.evaluate(async () => (await window.axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id))
  assert.deepEqual(violations, [])
  await page.clock.setFixedTime(new Date('2026-12-29T18:30:00Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  assert.equal(await page.locator('[data-apply][href]').count(), 0)
  const noDeadline = examples.find(j => j.deadline === null)
  await page.clock.setFixedTime(new Date('2027-01-01T18:29:59Z'))
  await page.goto(server.url + 'jobs/' + noDeadline.slug + '/')
  assert.match(await page.locator('[data-countdown]').textContent(), /Deadline not disclosed/)
  assert.equal(await page.locator('[data-apply]').getAttribute('href'), noDeadline.applyUrl)
  await page.clock.setFixedTime(new Date('2027-01-01T18:30:00Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  assert.equal(await page.locator('[data-apply][href]').count(), 0)
  assert.equal(await page.locator('[data-apply]').isVisible(), false)
  assert.equal(await page.locator('[data-countdown]').textContent(), 'Needs re-verification')
  await page.setViewportSize({width: 360, height: 844})
  await page.screenshot({ path: 'artifacts/individual/stale-mobile.png', fullPage: true })
  assert.deepEqual(errors, [])
  console.log('PASS: absent directory and feeds; all 15 isolated detail routes, canonical sharing, exact expiry, mobile layout and accessibility.')
} finally {
  await browser.close()
  server.close()
}
