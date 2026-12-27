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
  deadline: string
  deadlineTimezone?: string | null
  status: string
  addedOn: string
}
const midnights = new Map<string,number>()
export function cutoff(j: Dates) {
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
export function state(j: Dates, now: number) {
  const end = cutoff(j),
    z = j.deadlineTimezone || india,
    added = Date.parse(j.addedOn)
  const days = (Date.parse(day(end - 1, z)) - Date.parse(day(now, z))) / 86400000
  const active = j.status === 'live' && now < end && added <= now
  return {
    active,
    end,
    days,
    soon: active && days <= 3,
    today: day(added) === day(now),
    fresh: active && now - added < 172800000,
    label: !active
      ? 'Closed'
      : days === 0
        ? 'Closing today'
        : days + ' day' + (days === 1 ? '' : 's') + ' left',
  }
}
