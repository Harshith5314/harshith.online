import fs from 'node:fs'
import records from '../src/data/jobs.json' with { type: 'json' }
import type { Job } from '../src/lib/schema.ts'
const jobs = records as Job[]
const write = (name: string, data: string) => fs.writeFileSync('dist/' + name, data)
// No sitemap, feed, manifest, directory or public catalog export.
write('robots.txt', 'User-agent: *\nAllow: /\n')
const forbidden = ['jobs/index.html', 'saved/index.html', 'rss.xml', 'jobs.xml', 'sitemap.xml']
for (const name of forbidden) if (fs.existsSync('dist/' + name)) throw Error('Public directory artifact: ' + name)
if (fs.existsSync('dist/jobs')) {
  const expected = new Set(jobs.map(j => j.slug))
  for (const name of fs.readdirSync('dist/jobs')) if (!expected.has(name)) throw Error('Unexpected job route: ' + name)
}
let size = 0
const files = fs
  .readdirSync('dist', { recursive: true, encoding: 'utf8' })
  .map((p) => 'dist/' + p.replaceAll('\\', '/'))
  .filter((p) => fs.statSync(p).isFile())
for (const file of files) {
  const data = fs.readFileSync(file),
    bytes = data.length
  if (
    bytes >= 25 * 1024 ** 2 ||
    (/\.pdf$/i.test(file) && bytes >= 1e7) ||
    (/\.(png|webp|jpe?g|gif|svg)$/i.test(file) && bytes >= 200000)
  )
    throw Error('Oversized ' + file)
  if (/\.(html|js|json|xml)$/i.test(file)) {
    for (const job of jobs) {
      if (file === 'dist/jobs/' + job.slug + '/index.html') continue
      if (data.includes('/jobs/' + job.slug + '/') || data.includes(JSON.stringify(job.applyUrl)))
        throw Error('Cross-listing data leak: ' + file)
    }
  }
  if (data.includes('pending-only-983') || (data.includes('Testwork Labs') && !process.env.TEST_ONLY))
    throw Error('Fixture leak ' + file)
  size += bytes
}
if (size >= 1e9 || files.length >= 20000) throw Error('Hosting budget exceeded')
console.log(files.length, 'files,', size, 'bytes')
