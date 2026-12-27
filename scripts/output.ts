import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { site } from '../config.mjs'
import config from '../src/data/site.json' with { type: 'json' }
import jobs from '../src/data/jobs.json' with { type: 'json' }
import { state } from '../src/lib/time.ts'
import type { Job } from '../src/lib/schema.ts'
const write = (name: string, data: string) => fs.writeFileSync('dist/' + name, data)
const url = (path: string) => new URL(path, site).href
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const roles = jobs as Job[]
const active = roles.filter((j) => state(j, Date.now()).active)
const omit = [
  'offline/',
  'jobs/expired/',
  'saved/',
  ...roles.filter((j) => !active.includes(j)).map((j) => 'jobs/' + j.slug + '/'),
]
const targets = fs
  .readdirSync('dist', { recursive: true, encoding: 'utf8' })
  .filter((p) => p.endsWith('index.html'))
  .map((p) => p.replaceAll('\\', '/').replace('index.html', ''))
  .filter((p) => !omit.includes(p))
const items = active.map((j) => [j.role + ' at ' + j.company, 'jobs/' + j.slug + '/', j.addedOn])
for (const folder of ['guides', 'news'])
  for (const file of fs.readdirSync('src/content/' + folder)) {
    const body = fs.readFileSync('src/content/' + folder + '/' + file, 'utf8')
    const field = (k: string) =>
      body.match(new RegExp('^' + k + ': (.+)$', 'm'))![1].replace(/^['"]|['"]$/g, '')
    items.push([
      field('title'),
      (folder === 'guides' ? 'learn/' : 'news/') + file.replace('.md', '/'),
      field('date'),
    ])
  }
write(
  'sitemap.xml',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    targets.map((p) => '<url><loc>' + escape(url(p)) + '</loc></url>').join('') +
    '</urlset>',
)
write('robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + url('sitemap.xml'))
for (const kind of ['rss', 'jobs', 'posts'])
  write(
    kind + '.xml',
    '<rss version="2.0"><channel><title>' +
      escape(config.name) +
      '</title><description>' +
      escape(config.description) +
      '</description><link>' +
      site +
      '</link>' +
      items
        .filter((i) => kind === 'rss' || i[1].startsWith('jobs/') === (kind === 'jobs'))
        .sort((a, b) => Date.parse(b[2]) - Date.parse(a[2]))
        .map(
          ([t, p, d]) =>
            '<item><title>' +
            escape(t) +
            '</title><link>' +
            url(p) +
            '</link><guid>' +
            url(p) +
            '</guid><pubDate>' +
            new Date(d).toUTCString() +
            '</pubDate></item>',
        )
        .join('') +
      '</channel></rss>',
  )
write(
  'manifest.webmanifest',
  JSON.stringify({
    name: config.name,
    short_name: config.logo,
    start_url: './',
    scope: './',
    display: 'standalone',
    theme_color: '#080C10',
    background_color: '#080C10',
    icons: [192, 512].map((n) => ({ src: 'icon' + n + '.png', sizes: n + 'x' + n, type: 'image/png' })),
  }),
)
fs.mkdirSync('dist/offline', { recursive: true })
write(
  'offline/index.html',
  '<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body><h1>You’re offline</h1><p>Reconnect to check current openings.</p><a href="' +
    site.pathname +
    '">Try again</a></body></html>',
)
let size = 0
const files = fs
  .readdirSync('dist', { recursive: true, encoding: 'utf8' })
  .map((p) => 'dist/' + p)
  .filter((p) => fs.statSync(p).isFile())
const hash = createHash('sha256')
for (const file of files) {
  const data = fs.readFileSync(file),
    bytes = data.length
  hash.update(data)
  if (
    bytes >= 25 * 1024 ** 2 ||
    (/\.pdf$/i.test(file) && bytes >= 1e7) ||
    (/\.(png|webp|jpe?g|gif|svg)$/i.test(file) && bytes >= 200000)
  )
    throw Error('Oversized ' + file)
  if (data.includes('pending-only-983') || (data.includes('Testwork Labs') && !process.env.TEST_ONLY))
    throw Error('Fixture leak ' + file)
  size += bytes
}
write(
  'sw.js',
  fs.readFileSync('dist/sw.js', 'utf8').replace('VERSION_TOKEN', hash.digest('hex').slice(0, 14)),
)
if (size >= 1e9 || files.length >= 20000) throw Error('Hosting budget exceeded')
console.log(files.length, 'files,', size, 'bytes')
