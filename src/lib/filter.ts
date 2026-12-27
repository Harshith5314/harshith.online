import { state } from './time.ts'
import type { Job } from './schema.ts'
export function select(jobs: Job[], kind: string, f: URLSearchParams, now: number) {
  const sort = f.get('sort'),
    unit = f.get('unit') || 'INR/month'
  const pay = (j: Job) =>
    j.currency + '/' + j.compensationPeriod === unit ? (j.salaryMax ?? j.salaryMin ?? -1) : -1
  return jobs
    .filter((j) => {
      const s = state(j, now)
      if (kind === 'expired' ? s.active : !s.active) return false
      const tags: Record<string, string[]> = {
        batch: j.eligibleBatches.map(String),
        experience: j.experienceLevels,
        type: j.opportunityTypes,
        employment: [j.employmentType || ''],
        mode: [j.workMode || ''],
        location: j.locations,
        qualification: j.qualifications,
        skill: [...j.requiredSkills, ...j.preferredSkills],
        company: [j.company],
      }
      const has = (key: string, v: string) => tags[key].some((x) => x.toLowerCase() === v.toLowerCase())
      const presets: Record<string, boolean> = {
        freshers: has('experience', 'fresher'),
        experienced: has('experience', 'experienced'),
        internships: has('type', 'internship'),
        'off-campus': has('type', 'off-campus'),
        remote: has('mode', 'remote'),
        today: s.today,
        'closing-soon': s.soon,
        soon: s.soon,
      }
      if (presets[kind] === false || (f.has('soon') && !s.soon)) return false
      for (const key in tags) if (f.has(key) && !f.getAll(key).some((v) => has(key, v))) return false
      if (f.get('since') && (!j.postedOn || j.postedOn < f.get('since')!)) return false
      if (
        (f.get('min') || f.get('max')) &&
        (pay(j) < 0 ||
          pay(j) < Number(f.get('min')) ||
          (f.get('max') && (j.salaryMin ?? pay(j)) > Number(f.get('max'))))
      )
        return false
      return [j.role, j.team, j.reqId, ...Object.values(tags).flat()]
        .join(' ')
        .toLowerCase()
        .includes((f.get('q') || '').trim().toLowerCase())
    })
    .sort(
      (a, b) =>
        (sort === 'company'
          ? a.company.localeCompare(b.company)
          : sort === 'pay'
            ? pay(b) - pay(a)
            : sort === 'end'
              ? state(a, now).end - state(b, now).end
              : (Date.parse(b.addedOn) - Date.parse(a.addedOn)) * (sort === 'old' ? -1 : 1)) ||
        a.slug.localeCompare(b.slug),
    )
}
