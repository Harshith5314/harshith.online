import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { serve, options } from './server.mjs'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
const root = await serve('dist')
const nested = await serve('artifacts/fixture', '/harshith.online/')
const browser = await chromium.launch({ ...options, timeout: 120000 })
const path = 'artifacts/release-accessibility'
mkdirSync(path, { recursive: true })
const results = [],
  failures = []
const axeScript = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
const routes = [
  ['', 'home'],
  ['jobs/', 'jobs'],
  ['resources/', 'resources'],
  ['resources/prep/', 'resource'],
  ['tools/', 'ai-tools'],
  ['tools/utilities/', 'utilities'],
  ['tools/json/', 'json'],
  ['tools/resume-builder/', 'resume'],
  ['tools/resume-analyzer/', 'analyzer'],
  ['tools/regex/', 'regex'],
  ['tools/markdown/', 'markdown'],
  ['learn/', 'learn'],
  ['learn/two-pointers/', 'guide'],
  ['news/', 'news'],
  ['saved/', 'saved'],
]
const fixtureRoutes = [
  ['jobs/', 'fixture-board'],
  ['jobs/example-role/', 'fixture-detail'],
]
const screenshots = new Set([
  'home',
  'jobs',
  'resources',
  'json',
  'resume',
  'guide',
  'fixture-board',
  'fixture-detail',
])
async function scan(page, scheme, server, route, key) {
  await page.setViewportSize({ width: 640, height: 480 })
  const response = await page.goto(server.url + route, { waitUntil: 'load' })
  assert.equal(response.status(), 200)
  if (key === 'resume') {
    await page.locator('#example').click()
    await page.evaluate(() => window.scrollTo(0, 0))
  }
  await page.evaluate(axeScript)
  const violations = await page.evaluate(async () =>
    (
      await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
    ).violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
    })),
  )
  const viewport = await page.evaluate(() => ({
    width: innerWidth,
    dpr: devicePixelRatio,
    scrollWidth: document.documentElement.scrollWidth,
    clipped: [...document.querySelectorAll('h1,h2,h3,button,a,summary,label')]
      .filter((e) => {
        const r = e.getBoundingClientRect()
        return r.width > 1 && r.height > 1 && e.clientWidth > 1 && e.scrollWidth > e.clientWidth + 3
      })
      .map((e) => e.textContent.trim().slice(0, 80)),
  }))
  if (key === 'fixture-detail') {
    const style = await page
      .locator('.prose > a')
      .first()
      .evaluate((e) => getComputedStyle(e).textDecorationLine)
    assert.ok(style.includes('underline'), 'Job resource link needs visible underline')
  }
  if (key === 'home') {
    const palette = await page.evaluate(() => {
      const css = getComputedStyle(document.documentElement)
      const ratio = (a, b) => {
        const lum = (v) => {
          let c = v.trim().replace('#', '')
          if (c === 'white') c = 'ffffff'
          if (c.length === 3) c = [...c].map((x) => x + x).join('')
          const rgb = [0, 2, 4]
            .map((n) => parseInt(c.slice(n, n + 2), 16) / 255)
            .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
          return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
        }
        const l = [lum(a), lum(b)].sort((a, b) => a - b)
        return (l[1] + 0.05) / (l[0] + 0.05)
      }
      const vals = {}
      for (const fg of ['--ink', '--sub', '--a'])
        for (const bg of ['--bg', '--card', '--up'])
          vals[fg + '/' + bg] = ratio(css.getPropertyValue(fg), css.getPropertyValue(bg))
      return vals
    })
    for (const [pair, value] of Object.entries(palette))
      assert.ok(value >= 4.5, scheme + ' ' + pair + ' contrast ' + value)
    results.push({ scheme, palette })
  }
  results.push({ scheme, page: key, viewport, violations })
  if (viewport.scrollWidth > viewport.width || viewport.clipped.length || violations.length) {
    failures.push({ scheme, page: key, viewport, violations })
    console.error('FAIL', scheme, key, JSON.stringify({ viewport, violations }).slice(0, 1500))
  } else console.log('PASS', scheme, key, '200% zoom equivalent and WCAG scan')
  if (screenshots.has(key)) await page.screenshot({ path: path + '/' + scheme + '-' + key + '-200.png' })
}
try {
  for (const scheme of ['dark', 'light']) {
    // 1280 physical pixels at 200% zoom have a 640 CSS-pixel layout viewport.
    const page = await browser.newPage({
      colorScheme: scheme,
      deviceScaleFactor: 2,
      viewport: { width: 640, height: 480 },
    })
    page.setDefaultTimeout(30000)
    for (const [route, key] of routes) await scan(page, scheme, root, route, key)
    await page.clock.setFixedTime(new Date('2026-12-27T10:00Z'))
    for (const [route, key] of fixtureRoutes) await scan(page, scheme, nested, route, key)
    await page.close()
  }
  const nojs = await browser.newPage({ javaScriptEnabled: false })
  await nojs.goto(root.url + 'jobs/')
  assert.equal((await nojs.locator('#matches').textContent()).trim(), '0 results')
  assert.ok(await nojs.locator('.empty').isVisible())
  await nojs.goto(nested.url + 'jobs/')
  assert.equal(await nojs.locator('.job:visible').count(), 12)
  assert.equal(await nojs.locator('[data-apply][href]').count(), 0)
  await nojs.goto(nested.url + 'jobs/example-role/')
  assert.match(await nojs.locator('h1').textContent(), /Software engineering apprentice/)
  assert.equal(await nojs.locator('[data-apply][href]').count(), 0)
  assert.ok(await nojs.locator('noscript').first().isVisible())
  results.push({ noJavaScript: 'PASS' })
  console.log('PASS static job listings and readable details without JavaScript')
  await nojs.close()
  for (const [label, server] of [
    ['root', root],
    ['nested', nested],
  ]) {
    const p = await browser.newPage()
    await p.goto(server.url)
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await p.waitForFunction(() => !!navigator.serviceWorker.controller)
    const cdp = await p.context().newCDPSession(p)
    const install = await cdp.send('Page.getInstallabilityErrors')
    results.push({ pwaInstallability: label, diagnostics: install })
    assert.deepEqual(install.installabilityErrors, [])
    console.log('PASS Chromium installability diagnostics', label)
    await p.close()
  }
} catch (e) {
  failures.push({ error: String(e) })
  console.error('FAIL', e.message)
} finally {
  await browser.close()
  root.close()
  nested.close()
  writeFileSync(path + '/results.json', JSON.stringify({ results, failures }, null, 2))
}
if (failures.length) process.exitCode = 1
else console.log('ALL PASS')
