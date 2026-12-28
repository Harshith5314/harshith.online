import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { serve, options } from './server.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-qa-'))
fs.cpSync('dist', root, { recursive: true })
const release = await serve(root)
const nested = await serve('artifacts/fixture', '/harshith.online/')
const browser = await chromium.launch({ ...options, timeout: 120000 })
const failures = []
async function test(name, fn) {
  try {
    await fn()
    console.log('PASS', name)
  } catch (e) {
    failures.push(name + ': ' + e.message)
    console.error('FAIL', name, e.message)
  }
}
const viewport = { width: 390, height: 844 }
const page = await browser.newPage({ viewport, colorScheme: 'dark' })
page.setDefaultTimeout(20000)
const go = (url, target = page) => target.goto(url, { waitUntil: 'load' })
try {
  await test('search and system theme persistence', async () => {
    await go(release.url)
    await page.locator('#theme').click()
    await page.locator('#theme').click()
    await page.locator('#theme').click()
    await page.reload()
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'system')
    await page.emulateMedia({ colorScheme: 'light' })
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'system')
    await page.locator('[name=q]').fill('nonsense-unmatched-xyz')
    await page.waitForFunction(
      () => document.querySelector('#emptyTitle').textContent === 'No matching jobs',
    )
  })
  await test('modal focus containment and restoration', async () => {
    await go(release.url)
    await page.locator('[data-dialog=facets]').click()
    for (let n = 0; n < 35; n++) {
      await page.keyboard.press('Tab')
      assert.ok(
        await page.evaluate(
          () =>
            document.activeElement === document.body ||
            document.querySelector('#facets').contains(document.activeElement),
        ),
      )
    }
    await page.keyboard.press('Escape')
    assert.ok(await page.locator('[data-dialog=facets]').evaluate((e) => e === document.activeElement))
  })
  await test('expanded filters widths and route presets', async () => {
    const p = await browser.newPage({ viewport })
    await p.clock.setFixedTime(new Date('2026-12-27T10:00Z'))
    try {
      for (const [route, count] of [
        ['freshers', 15],
        ['internships', 14],
        ['remote', 14],
        ['experienced', 0],
      ]) {
        await go(nested.url + 'jobs/' + route + '/', p)
        assert.equal(await p.locator('.job:visible').count(), Math.min(12, count))
      }
      await go(nested.url + 'jobs/', p)
      await p.locator('[data-dialog=facets]').click()
      for (const w of [320, 360, 390, 430, 768, 1024, 1440, 1920]) {
        await p.setViewportSize({ width: w, height: 844 })
        const r = await p.locator('#facets').evaluate((e) => ({
          rect: e.getBoundingClientRect().toJSON(),
          scroll: e.scrollWidth,
          client: e.clientWidth,
          v: innerWidth,
        }))
        assert.ok(
          r.rect.left >= 0 && r.rect.right <= r.v + 1 && r.scroll <= r.client + 2,
          JSON.stringify(r),
        )
      }
      await p.keyboard.press('Escape')
      await p.setViewportSize({ width: 390, height: 844 })
      await p
        .locator('.job:visible h3,.job:visible h2')
        .first()
        .evaluate((e) => (e.textContent = 'Very long synthetic role title '.repeat(20)))
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    } finally {
      await p.close()
    }
  })
  await test('browser timezone and denied local storage', async () => {
    const p = await browser.newPage({ viewport, timezoneId: 'America/New_York' })
    await p.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new Error('Storage denied')
        },
      })
    })
    await p.clock.setFixedTime(new Date('2026-12-29T18:29:59Z'))
    try {
      await go(nested.url + 'jobs/example-role/', p)
      await p.locator('.save').first().click()
      assert.equal(await p.locator('.save').first().getAttribute('aria-pressed'), 'true')
      assert.match(await p.locator('#notice').textContent(), /Storage unavailable/)
      await p.clock.setFixedTime(new Date('2026-12-29T18:30:00Z'))
      await p.evaluate(() => window.dispatchEvent(new Event('pageshow')))
      assert.equal(await p.locator('[data-apply][href]').count(), 0)
      await p.clock.setFixedTime(new Date('2026-12-29T18:30:01Z'))
      await p.evaluate(() => window.dispatchEvent(new Event('focus')))
      assert.equal(await p.locator('[data-apply][href]').count(), 0)
    } finally {
      await p.close()
    }
  })
  await test('manifest and service worker upgrade isolation', async () => {
    await go(release.url)
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    const manifest = await (await page.request.get(release.url + 'manifest.webmanifest')).json()
    assert.equal(manifest.display, 'standalone')
    assert.equal(manifest.scope, './')
    assert.equal(manifest.icons.length, 2)
    const old = await page.evaluate(async () => {
      await caches.open('unrelated-cache')
      return (await caches.keys()).find((k) => k.startsWith('hub:'))
    })
    assert.ok(old)
    const sw = path.join(root, 'sw.js')
    let text = fs.readFileSync(sw, 'utf8')
    text = text.replace(
      /const current = nameKey \+ '[^']+'/,
      "const current = nameKey + 'extended-test-version'",
    )
    fs.writeFileSync(sw, text)
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready
      await reg.update()
    })
    await page.waitForFunction(async (old) => {
      const ks = await caches.keys()
      return (
        !ks.includes(old) &&
        ks.some((k) => k.endsWith('extended-test-version')) &&
        ks.includes('unrelated-cache')
      )
    }, old)
    const p = await browser.newPage({ viewport })
    await p.clock.setFixedTime(new Date('2026-12-27T10:00Z'))
    try {
      await go(nested.url, p)
      await p.locator('.job:visible .save').first().click()
      await go(nested.url + 'saved/', p)
      assert.equal(await p.locator('.job:visible').count(), 1)
      const wait = p.waitForEvent('download')
      await p.locator('#export').click()
      const file = await (await wait).path()
      assert.equal(JSON.parse(fs.readFileSync(file)).ids.length, 1)
      await p.locator('.job:visible .save').click()
      await p.setInputFiles('#import', file)
      await p.waitForFunction(() => document.querySelector('#total').textContent === '1')
      await p.setInputFiles('#import', {
        name: 'bad.json',
        mimeType: 'application/json',
        buffer: Buffer.from('{}'),
      })
      await p.waitForFunction(() => document.getElementById('notice').textContent.includes('Invalid'))
    } finally {
      await p.close()
    }
  })
} finally {
  await browser.close()
  release.close()
  nested.close()
  fs.rmSync(root, { recursive: true, force: true })
}
fs.writeFileSync('artifacts/extended-failures.json', JSON.stringify(failures, null, 2))
if (failures.length) process.exitCode = 1
else console.log('ALL PASS')
