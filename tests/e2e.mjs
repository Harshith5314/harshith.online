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
      const a = document.querySelector('.stick'),
        n = document.querySelector('.bottom')
      if (
        a &&
        n.offsetWidth &&
        a.getBoundingClientRect().bottom > n.getBoundingClientRect().top + 2 &&
        a.getBoundingClientRect().top < innerHeight
      )
        r.push('sticky overlap')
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
      await go('jobs/')
      await screens('fixture-board')
      assert.equal(await page.locator('.job:visible').count(), 12)
      await click('#more')
      assert.equal(await page.locator('.job:visible').count(), 15)
      await click('#view')
      assert.ok(await page.locator('.gridview').count())
      await go('jobs/?experience=fresher&batch=2026')
      assert.ok(await page.locator('.gridview').count(), 'grid view persists after navigation')
      assert.equal(await page.locator('.job:visible').count(), 1)
      await click('#view')
      await page.reload()
      assert.equal(await page.locator('.gridview').count(), 0, 'list view persists after reload')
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
      ['jobs/', 'empty'],
      ['resources/', 'resources'],
      ['tools/', 'tools'],
      ['tools/resume-builder/', 'resume'],
    ])
      await test(name, async () => {
        await go(path)
        if (name === 'resume') {
          await click('#example')
          await page.evaluate(() => window.scrollTo(0, 0))
        }
        await screens(name)
        if (name === 'home' || name === 'empty' || name === 'resources') await axe(name)
      })
    await test('navigation, theme and search', async () => {
      await width(360)
      await go('')
      await click('[data-dialog=drawer]')
      assert.ok(await page.isVisible('#drawer'))
      await page.keyboard.press('Escape')
      assert.ok(await page.locator('[data-dialog=drawer]').evaluate((e) => e === document.activeElement))
      await page.keyboard.press('/')
      await page.fill('#query', 'Python')
      assert.ok(await page.locator('#results a').count())
      await page.keyboard.press('Escape')
      await click('#theme')
      await click('#theme')
      await page.reload()
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
      await axe('light')
      await click('#theme')
    })
    await test('bookmark persistence, import/export', async () => {
      await go('resources/')
      await page.selectOption('#category', 'DSA')
      await click('.item:visible .save')
      await go('tools/')
      await click('.item .save')
      await go('saved/')
      await screens('saved')
      assert.equal(await page.locator('.item:visible').count(), 2)
      const wait = page.waitForEvent('download')
      await click('#export')
      const file = await (await wait).path()
      assert.equal(JSON.parse(fs.readFileSync(file)).ids.length, 2)
      await click('.item:visible .save')
      await page.setInputFiles('#import', file)
      await page.waitForFunction(() => document.querySelector('#total').textContent === '2')
      await page.setInputFiles('#import', {
        name: 'bad.json',
        mimeType: 'application/json',
        buffer: Buffer.from('{}'),
      })
      await page.waitForFunction(() => document.getElementById('notice').textContent.includes('Invalid'))
    })
    await test('resume and PDF', async () => {
      await go('tools/resume-builder/')
      await click('#example')
      await click('#saveDraft')
      await click('#reset')
      await click('#restore')
      assert.match(await page.locator('#paper').textContent(), /Alex Example/)
      const buffer = await page.pdf({ format: 'A4', preferCSSPageSize: true })
      await click('#delete')
      await go('tools/resume-analyzer/')
      await page.setInputFiles('#pdf', { name: 'synthetic.pdf', mimeType: 'application/pdf', buffer })
      await page.waitForFunction(
        () => document.querySelector('#a').value.includes('Alex Example'),
        null,
        { timeout: 20000 },
      )
      await page.fill('#b', 'Python SQL')
      await click('#run')
      assert.match(await page.locator('#output').textContent(), /100%/)
    })
    for (const [key, expected] of Object.entries({
      json: 'developer',
      csv: 'Hyderabad',
      base64: 'SGVs',
      url: '%26',
      timestamp: '2024-01-01',
      regex: '123',
      markdown: 'Study plan',
      diff: 'Python',
      count: '4 words',
      qr: 'Download PNG',
      color: 'rgb(88',
      'keyword-matcher': '50%',
      'resume-analyzer': '50%',
    }))
      await test(key, async () => {
        await go('tools/' + key + '/')
        await click('#example')
        await click('#run')
        await page.waitForFunction(
          (v) => document.querySelector('#output').textContent.includes(v),
          expected,
          { timeout: 20000 },
        )
        await click('#reset')
        assert.equal(await page.locator('#output').textContent(), '')
        await click('#run')
        assert.match(await page.locator('#output').textContent(), /Check input/)
      })
    await test('regex execution timeout and retry', async () => {
      await go('tools/regex/')
      await page.fill('#a', 'a'.repeat(34) + '!')
      await page.fill('#b', '(a+)+$')
      await click('#run')
      await page.waitForFunction(
        () => document.querySelector('#output').textContent.includes('Pattern stopped'),
        null,
        { timeout: 20000 },
      )
      await click('#example')
      await click('#run')
      await page.waitForFunction(
        () => document.querySelector('#output').textContent.includes('123'),
        null,
        { timeout: 20000 },
      )
    })
    await test('404 and keyboard zoom', async () => {
      const r = await page.goto(server.url + 'missing/')
      assert.equal(r.status(), 404)
      await click('[data-dialog=finder]')
      await page.keyboard.press('Escape')
      await go('')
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
