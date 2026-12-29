import { state } from '../lib/time'
const card = document.querySelector<HTMLElement>('[data-job]')
if (card) {
  const data = card.dataset
  const dates = { deadline: data.deadline || null, verifiedOn: data.verified || '', deadlineTimezone: data.zone, status: data.status!, addedOn: data.added! }
  const link = card.querySelector<HTMLAnchorElement>('[data-apply]')!
  let alarm: number
  function refresh() {
    const now = Date.now(), s = state(dates, now)
    card!.querySelector('[data-countdown]')!.textContent = s.label
    card!.querySelector<HTMLElement>('[data-fresh]')!.hidden = !s.fresh
    link.setAttribute('aria-disabled', String(!s.active))
    link.hidden = s.stale
    const instructions = card!.querySelector<HTMLElement>('[data-instructions]')
    if (instructions) instructions.hidden = !s.active
    if (s.active) link.href = data.applyUrl!
    else {
      link.removeAttribute('href')
    }
    clearTimeout(alarm)
    if (s.active) alarm = window.setTimeout(refresh, Math.min(60000, Math.max(10, s.end - now)))
  }
  refresh()
  for (const event of ['pageshow', 'focus']) addEventListener(event, refresh)
  document.addEventListener('visibilitychange', refresh)
}
