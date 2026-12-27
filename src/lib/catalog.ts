import { getCollection } from 'astro:content'
import data from '../data/jobs.json'
import type { Job } from './schema'
import socials from '../data/socials.json'
import { href } from './links'
export const jobs = data as Job[]
export const guides = (await getCollection('guides')).sort((a, b) =>
  b.data.date.localeCompare(a.data.date),
)
export const news = (await getCollection('news')).sort((a, b) => b.data.date.localeCompare(a.data.date))
export const resources = (await getCollection('resources')).map((x) => x.data)
export const tools = (await getCollection('tools')).map((x) => x.data)
export const utilities: Record<string, string> = {
  'resume-builder': 'Resume builder',
  'resume-analyzer': 'Resume analyzer',
  'keyword-matcher': 'Keyword matcher',
  json: 'JSON formatter',
  csv: 'JSON to CSV',
  base64: 'Base64 codec',
  url: 'URL codec',
  timestamp: 'Unix timestamp',
  regex: 'Regex tester',
  markdown: 'Markdown preview',
  diff: 'Text comparison',
  count: 'Word counter',
  qr: 'QR generator',
  color: 'Color converter',
}
export const boards: Record<string, string> = {
  jobs: 'All jobs',
  today: 'Added today',
  freshers: 'Fresher jobs',
  internships: 'Internships',
  'off-campus': 'Off-campus jobs',
  experienced: 'Experienced roles',
  remote: 'Remote jobs',
  'closing-soon': 'Closing soon',
  expired: 'Expired jobs',
}
export const info: Record<string, string> = {
  about: 'About',
  contact: 'Contact',
  terms: 'Terms',
  privacy: 'Privacy',
  disclaimer: 'Disclaimer',
  report: 'Report a job',
  submit: 'Submit a job',
  'submit-resource': 'Submit a resource',
}
export const searchIndex = [
  ...jobs.map((j) => ({
    name: j.role + ' · ' + j.company,
    path: 'jobs/' + j.slug,
    text: [...j.requiredSkills, ...j.locations, ...j.qualifications, ...j.eligibleBatches, j.reqId].join(
      ' ',
    ),
    key: 'j:' + j.id,
    dates: {
      deadline: j.deadline,
      deadlineTimezone: j.deadlineTimezone,
      status: j.status,
      addedOn: j.addedOn,
    },
  })),
  ...resources.map((r) => ({
    name: r.title,
    path: 'resources/' + r.id,
    text: r.category + ' ' + r.description,
    key: 'r:' + r.id,
  })),
  ...tools.map((t) => ({
    name: t.title,
    path: 'tools#' + t.id,
    text: t.categories.join(' '),
    key: 't:' + t.id,
  })),
  ...[...guides, ...news].map((p) => ({
    name: p.data.title,
    path: (p.collection === 'news' ? 'news/' : 'learn/') + p.id,
    text: p.body?.replace(/[^\w ]/g, ' ').slice(0, 450) || '',
    key: 'p:' + p.id,
  })),
  ...Object.entries(utilities).map(([k, name]) => ({ name, path: 'tools/' + k, text: 'utility' })),
  ...['jobs', 'resources', 'learn', 'tools', 'news', 'saved', ...Object.keys(info)].map((k) => ({
    name: info[k] || k,
    path: k,
    text: '',
  })),
]
export const issue = (type: string) => socials.github + '/issues/new?template=' + type + '.yml'
export const jobPath = (k: string) => href(k === 'jobs' ? 'jobs' : 'jobs/' + k)
