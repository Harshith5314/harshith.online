import data from '../data/jobs.json'
import type { Job } from './schema'
import socials from '../data/socials.json'
import { href } from './links'
export const jobs = data as Job[]
export const boards: Record<string, string> = {
  jobs: 'All jobs',
  freshers: 'Freshers',
  experienced: 'Experienced',
  internships: 'Internships',
  'off-campus': 'Off-campus',
  remote: 'Remote jobs',
  today: 'Added today',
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
}
export const issue = (type: string) => socials.github + '/issues/new?template=' + type + '.yml'
export const jobPath = (k: string) => href(k === 'jobs' ? '' : 'jobs/' + k)
