import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'parse5'
import { jobMarker } from '../src/lib/job-marker.ts'
import { examples } from './fixtures/jobs.mjs'
const root = 'artifacts/fixture'
const site = 'https://example.org/harshith.online/'
const nodes = (tree) => [tree, ...(tree.childNodes || []).flatMap(nodes)]
const attrs = n => Object.fromEntries((n.attrs || []).map(a => [a.name, a.value]))
for (const forbidden of ['jobs/index.html','saved/index.html','jobs/freshers/index.html','rss.xml','jobs.xml','sitemap.xml','manifest.webmanifest']) {
  assert.ok(!fs.existsSync(path.join(root, forbidden)), forbidden)
}
assert.deepEqual(fs.readdirSync(root + '/jobs').sort(), examples.map(j => j.slug).sort())
for (const job of examples) {
  const html = fs.readFileSync(root + '/jobs/' + job.slug + '/index.html','utf8')
  const list = nodes(parse(html))
  assert.equal(attrs(list.find(n => n.tagName === 'meta' && attrs(n).name === 'harshith-job-fingerprint')).content, jobMarker(job))
  const cards = list.filter(n => attrs(n)['data-job'])
  assert.equal(cards.length,1)
  assert.equal(attrs(cards[0])['data-job'],job.id)
  assert.equal(attrs(cards[0])['data-apply-url'],job.applyUrl)
  const url = site + 'jobs/' + job.slug + '/'
  assert.equal(attrs(list.find(n => n.tagName === 'link' && attrs(n).rel === 'canonical')).href,url)
  assert.equal(attrs(list.find(n => 'data-copy' in attrs(n)))['data-share'],url)
  assert.equal(attrs(list.find(n => attrs(n).href?.startsWith('https://wa.me/'))).href,'https://wa.me/?text=' + encodeURIComponent(url))
  assert.equal(attrs(list.find(n => n.tagName === 'meta' && attrs(n).name === 'robots')).content,'noindex, nofollow, noarchive')
  assert.equal(list.filter(n => n.tagName === 'a' && attrs(n).href?.includes('/jobs/')).length,0)
  assert.ok(!html.includes('data-jobs='))
  for (const other of examples.filter(j => j.id !== job.id)) {
    assert.ok(!html.includes('/jobs/' + other.slug + '/'))
    assert.ok(!html.includes(JSON.stringify(other.applyUrl)))
  }
}
for (const file of fs.readdirSync(root + '/_astro')) {
  const content = fs.readFileSync(root + '/_astro/' + file)
  for (const j of examples) assert.ok(!content.includes(j.applyUrl), file)
}
console.log('PASS: all 15 independent pages, exact share URLs, no public directory/feed, no cross-job payload or shared-bundle job data.')
