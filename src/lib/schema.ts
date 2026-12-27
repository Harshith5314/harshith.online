import { z } from 'zod'
import { day, cutoff } from './time.ts'
const text = z.string().trim().min(1),
  id = text.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  list = z.array(text),
  opt = text.nullable(),
  amount = z.number().finite().nonnegative().nullable()
export const https = text.url().refine((v) => {
  try {
    let u = new URL(v)
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && !v.includes('\\')
  } catch {
    return false
  }
}, 'Expected HTTPS destination')
const date = z.string().date(),
  instant = z.string().datetime({ offset: true })
export const jobSchema = z
  .object({
    id,
    slug: id.refine(
      (v) =>
        ![
          'today',
          'freshers',
          'internships',
          'off-campus',
          'experienced',
          'remote',
          'closing-soon',
          'expired',
        ].includes(v),
      'Reserved route',
    ),
    employerId: id,
    company: text,
    companyLogo: z
      .string()
      .regex(/^images\/[\w-]+\.webp$/)
      .nullable(),
    role: text,
    team: opt,
    reqId: opt,
    summary: text,
    responsibilities: list,
    locations: list.min(1),
    workMode: z.enum(['Remote', 'Hybrid', 'On-site']).nullable(),
    employmentType: opt,
    opportunityTypes: list,
    experienceLevels: list,
    experienceMin: amount,
    experienceMax: amount,
    eligibleBatches: z.array(z.number().int().min(1900).max(2200)),
    qualifications: list,
    eligibility: opt,
    requiredSkills: list,
    preferredSkills: list,
    salaryMin: amount,
    salaryMax: amount,
    stipend: amount,
    currency: opt,
    compensationPeriod: opt,
    postedOn: date.nullable(),
    addedOn: instant,
    deadline: z.union([date, instant]),
    deadlineTimezone: opt.refine((s) => {
      try {
        day(0, s || undefined)
        return true
      } catch {
        return false
      }
    }, 'Invalid time zone'),
    verifiedOn: date,
    status: z.enum(['closed', 'live']),
    applyUrl: https,
    sourceUrl: https.nullable(),
    applicationSteps: list.min(1),
    preparationResources: z.array(id),
  })
  .strict()
export type Job = z.infer<typeof jobSchema>
export type Employers = Record<string, { company: string; prefix: string }>
export function validate(input: unknown, owners: Employers, now = Date.now()) {
  const seen = new Set<string>()
  return z
    .array(z.unknown())
    .parse(input)
    .map((raw, i) => {
      const res = jobSchema.safeParse(raw)
      const label = (raw as Job)?.id || 'record ' + i
      function fail(s: string): never {
        throw Error(label + ' • ' + s)
      }
      if (!res.success)
        throw Error(
          label + ' ' + res.error.issues.map((x) => x.path.join('.') + ' ' + x.message).join(', '),
        )
      const j = res.data,
        em = owners[j.employerId]
      if (!em || em.company !== j.company) fail('employerId unresolved')
      const u = new URL(j.applyUrl),
        p = new URL(https.parse(em.prefix))
      if (
        p.origin !== u.origin ||
        !p.pathname.endsWith('/') ||
        !u.pathname.startsWith(p.pathname) ||
        u.pathname === p.pathname ||
        /%2f|%5c|%25/i.test(u.pathname) ||
        [...u.searchParams.keys()].some((k) => /redirect|returnurl|^url$/i.test(k))
      )
        fail('applyUrl outside approved tenant')
      u.hash = ''
      for (const key of [...u.searchParams.keys()])
        if (/^(utm_|source$|ref$)/i.test(key)) u.searchParams.delete(key)
      u.searchParams.sort()
      for (const [k, v] of Object.entries({
        id: j.id,
        slug: j.slug,
        applyUrl: u.href.replace(/\/$/, ''),
        reqId: j.reqId && j.employerId + ':' + j.reqId.toLowerCase(),
      })) {
        if (!v) continue
        if (seen.has(k + v)) fail('duplicate ' + k)
        seen.add(k + v)
      }
      if (
        (j.salaryMin ?? 0) > (j.salaryMax ?? Infinity) ||
        (j.experienceMin ?? 0) > (j.experienceMax ?? Infinity)
      )
        fail('salary or experience range')
      if (
        [j.salaryMin, j.salaryMax, j.stipend].some((x) => x !== null) &&
        (!j.currency || !j.compensationPeriod)
      )
        fail('currency and compensationPeriod required')
      if (
        j.verifiedOn > day(now) ||
        Date.parse(j.addedOn) > now ||
        (j.postedOn && j.postedOn > j.verifiedOn)
      )
        fail('postedOn, addedOn or verifiedOn invalid')
      if (j.status === 'live' && j.postedOn && cutoff(j) <= Date.parse(j.postedOn) - 86400000)
        fail('deadline before posting')
      return j
    })
}
export const resource = z.object({
  id,
  title: text,
  description: text,
  category: text,
  level: text,
  updated: date,
  tags: list,
  format: text,
  url: z.union([https, z.string().regex(/^(learn\/[\w-]+(#[\w-]+)?|files\/[\w-]+\.pdf)$/)]).nullable(),
  keyword: text.optional(),
  post: https.optional(),
  thumbnail: z
    .string()
    .regex(/^images\/[\w-]+\.webp$/)
    .optional(),
})
export const tool = z.object({
  id,
  title: text,
  description: text,
  best: text,
  features: list.min(1),
  alternatives: list,
  categories: list.min(1),
  checked: date,
  url: https,
  pricing: https,
  limit: text,
  tier: z.enum(['Free', 'Freemium', 'Trial', 'Paid']),
  license: text.optional(),
})
