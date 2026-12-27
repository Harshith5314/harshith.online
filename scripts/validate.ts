import { readFileSync as read } from 'node:fs'
import { validate, resource, tool, https } from '../src/lib/schema.ts'
import { state, day } from '../src/lib/time.ts'
const load = (n: string) => JSON.parse(read('src/data/' + n + '.json', 'utf8'))
const now = Date.now(),
  jobs = validate(load('jobs'), load('employers'), now)
for (const [key, schema] of [
  ['resources', resource],
  ['tools', tool],
] as const) {
  const items = schema.array().parse(load(key))
  if (new Set(items.map((x) => x.id)).size !== items.length) throw Error('duplicate ' + key + ' id')
}
for (const [k, v] of Object.entries(load('socials')))
  if (k !== 'handle' && v) {
    if (k === 'posts') {
      for (const p of v as any[]) https.parse(p.url)
    } else https.parse(v)
  }
const ids = new Set(load('resources').map((x: any) => x.id))
for (const j of jobs)
  if (j.preparationResources.some((r) => !ids.has(r))) throw Error(j.id + ' preparationResources')
const report: Record<string, string[]> = {
  active: [],
  expired: [],
  closing: [],
  review: [],
  pending: load('pending-jobs').map((x: any) => x.id),
}
jobs.forEach((j) => {
  const s = state(j, now)
  report[s.active ? 'active' : 'expired'].push(j.id)
  if (s.soon) report.closing.push(j.id)
  if (s.active && Date.parse(day(now)) - Date.parse(j.verifiedOn) >= load('site').reviewDays * 86400000)
    report.review.push(j.id)
  if (j.reqId && jobs.some((x) => x.employerId !== j.employerId && x.reqId === j.reqId))
    report.review.push(j.id)
})
console.log(report, 'No invalid links, duplicates or missing live fields detected.')
