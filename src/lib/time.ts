import site from '../data/site.json' with { type: 'json' }
export const india = 'Asia/Kolkata'
const formats = new Map<string, Intl.DateTimeFormat>()
export function day(now: number, zone = india) {
  if (!formats.has(zone))
    formats.set(
      zone,
      new Intl.DateTimeFormat('sv-SE', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }),
    )
  return formats.get(zone)!.format(now)
}
export type Dates = {
  deadline: string | null
  deadlineTimezone?: string | null
  status: string
  addedOn: string
  verifiedOn: string
}
const midnights = new Map<string,number>()
export function cutoff(j: Dates) {
  if (j.deadline === null) return Infinity
  if (j.deadline.includes('T')) return Date.parse(j.deadline)
  const zone = j.deadlineTimezone || india
  const key = zone + ":" + j.deadline
  const cached = midnights.get(key)
  if (cached !== undefined) return cached
  let lo = Date.parse(j.deadline) - 86400000,
    hi = lo + 3 * 86400000
  while (hi - lo > 1) {
    let mid = Math.floor((hi + lo) / 2)
    if (day(mid, zone) > j.deadline) hi = mid
    else lo = mid
  }
  midnights.set(key,hi)
  return hi
}
// Verification is a calendar date in IST, not a known instant. Use the start of
// that date, so the seven-day safeguard never extends beyond seven elapsed days.
export function verificationCutoff(verifiedOn: string) {
  const start = Date.parse(verifiedOn + 'T00:00:00+05:30')
  return Number.isFinite(start) ? start + site.reviewDays * 86400000 : -Infinity
}
export function state(j: Dates, now: number) {
  const deadlineEnd = cutoff(j),
    reviewEnd = verificationCutoff(j.verifiedOn),
    end = Math.min(deadlineEnd, reviewEnd),
    z = j.deadlineTimezone || india,
    added = Date.parse(j.addedOn)
  const days = j.deadline === null ? null :
    (Date.parse(day(deadlineEnd - 1, z)) - Date.parse(day(now, z))) / 86400000
  const closed = j.status === 'closed' || now >= deadlineEnd
  const stale = !closed && j.status === 'live' && now >= reviewEnd
  const active = j.status === 'live' && !closed && !stale && added <= now
  return {
    active,
    closed,
    stale,
    end,
    days,
    soon: active && days !== null && days <= 3,
    today: day(added) === day(now),
    fresh: active && now - added < 172800000,
    label: closed
      ? 'Closed'
      : stale
        ? 'Needs re-verification'
        : !active
          ? 'Unavailable'
          : days === null
            ? 'Open · Deadline not disclosed'
            : days === 0
              ? 'Closing today'
              : days + ' day' + (days === 1 ? '' : 's') + ' left',
  }
}
