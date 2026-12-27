import lighthouse from 'lighthouse'
import { chromium } from 'playwright'
import { serve, options } from './server.mjs'
import fs from 'node:fs'
const dest = process.env.AUDIT_DIR || 'artifacts/audit'
fs.mkdirSync(dest, { recursive: true })
const server = await serve(process.env.AUDIT_ROOT || 'dist')
const browser = await chromium.launch({
  ...options,
  args: [...options.args, '--remote-debugging-port=9322'],
  timeout: 120000,
})
const data = { browser: browser.version(), results: {} }
try {
  for (let n = 1; n <= 3; n++)
    for (const route of ['', 'jobs/', 'resources/prep/', 'tools/json/']) {
      const name = route.replaceAll('/', '-') || 'home-',
        file = dest + '/' + name + n + '.json'
      if (!fs.existsSync(file)) {
        const { lhr } = await lighthouse(server.url + route, {
          port: 9322,
          hostname: '127.0.0.1',
          logLevel: 'error',
          onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
          maxWaitForLoad: 60000,
        })
        if (lhr.runtimeError) throw Error(lhr.runtimeError.message)
        fs.writeFileSync(file, JSON.stringify(lhr))
      }
      const r = JSON.parse(fs.readFileSync(file))
      const scores = [
        ...['performance', 'accessibility', 'best-practices', 'seo'].map((k) =>
          Math.round(r.categories[k].score * 100),
        ),
        Math.round(r.audits['largest-contentful-paint'].numericValue),
        r.audits['cumulative-layout-shift'].numericValue,
      ]
      ;(data.results[name] ??= []).push(scores)
      console.log(name, n, scores)
      fs.writeFileSync(dest + '/summary.json', JSON.stringify(data, null, 2))
    }
} finally {
  await browser.close()
  server.close()
}
