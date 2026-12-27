import records from '../data/jobs.json'
import type { Job } from '../lib/schema'
import { state, day, cutoff } from '../lib/time'
import { select } from '../lib/filter'
import { read, store } from '../lib/storage'
const jobs = records as Job[],
  map = new Map(jobs.map((j) => [j.id, j]))
const form = document.querySelector<HTMLFormElement>('#filters')
const id = (s: string) => document.getElementById(s)!
let limit = 12,
  alarm: number,
  delay: number
const controls = form
  ? Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select'))
  : []
function load() {
  const url = new URLSearchParams(location.search)
  for (const c of controls) {
    const values = url.getAll(c.name)
    if (c.type === 'checkbox')
      (c as HTMLInputElement).checked = values.some((v) => v.toLowerCase() === c.value.toLowerCase())
    else if (c instanceof HTMLSelectElement)
      c.value = Array.from(c.options).find((o) => o.value === values[0])?.value ?? c.options[0].value
    else c.value = values[0] || ''
  }
  limit = 12
  render()
}
function params() {
  const p = new URLSearchParams()
  if (form)
    for (const [k, v] of new FormData(form))
      if (v && !((k === 'sort' && v === 'new') || (k === 'unit' && v === 'INR/month')))
        p.append(k, String(v))
  return p
}
function update(replace = false) {
  const p = params().toString()
  history[replace ? 'replaceState' : 'pushState']({}, '', location.pathname + (p ? '?' + p : ''))
  store('filters', p)
  limit = 12
  render()
}
function render() {
  const now = Date.now(),
    f = params(),
    active = jobs.filter((j) => state(j, now).active)
  const stats = [
    active.length,
    new Set(active.map((j) => j.employerId)).size,
    select(jobs, 'internships', new URLSearchParams(), now).length,
    select(jobs, 'today', new URLSearchParams(), now).length,
  ]
  document.querySelectorAll('[data-stat]').forEach((e, i) => {
    if (e.textContent !== String(stats[i])) e.textContent = String(stats[i])
  })
  document.querySelectorAll<HTMLElement>('[data-job]').forEach((card) => {
    const j = map.get(card.dataset.job!)!,
      s = state(j, now)
    card.querySelector('[data-countdown]')!.textContent = s.label
    card.querySelector<HTMLElement>('[data-fresh]')!.hidden = !s.fresh
    const a = card.querySelector<HTMLAnchorElement>('[data-apply]')!
    a.setAttribute('aria-disabled', String(!s.active))
    if (s.active) a.href = j.applyUrl
    else {
      a.removeAttribute('href')
      card.querySelector('[data-instructions]')?.remove()
      if (!card.closest('[data-board]')) document.querySelector('[data-schema="JobPosting"]')?.remove()
    }
  })
  document.querySelectorAll<HTMLElement>('[data-board]').forEach((board) => {
    const kind = board.dataset.board!,
      list = board.querySelector<HTMLElement>('.results')!
    const cards = Array.from(list.querySelectorAll<HTMLElement>('[data-job]'))
    const entries = select(jobs, kind, f, now).filter((j) => cards.some((c) => c.dataset.job === j.id))
    const shown = entries.slice(0, form ? limit : kind === 'latest' ? 6 : 3)
    const shownIds = new Set(shown.map((j) => j.id))
    const visible = cards.filter((c) => !c.hidden)
    const needsOrder = visible.map((c) => c.dataset.job).join('|') !== shown.map((j) => j.id).join('|')
    for (const c of cards) c.hidden = !shownIds.has(c.dataset.job!)
    if (needsOrder) {
      for (const j of shown) list.append(cards.find((c) => c.dataset.job === j.id)!)
    }
    board.querySelector<HTMLElement>('.empty')!.hidden = !!entries.length
    if (form) {
      const count = entries.length + ' results'
      if (id('matches').textContent !== count) id('matches').textContent = count
      id('more').hidden = shown.length >= entries.length
      list.classList.toggle('gridview', read<string>('view', 'list') === 'grid')
      id('chips').replaceChildren()
      for (const [k, v] of f) {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = k + ' · ' + v + ' ×'
        b.onclick = () => {
          const c = controls.find((x) => x.name === k && x.value === v)!
          if (c.type === 'checkbox') (c as HTMLInputElement).checked = false
          else c.value = c instanceof HTMLSelectElement ? c.options[0].value : ''
          update()
        }
        id('chips').append(b)
      }
    }
  })
  clearTimeout(alarm)
  if (!jobs.length) return
  const next = Math.min(
    cutoff({ addedOn: '', deadline: day(now), status: 'live' }),
    ...active
      .flatMap((j) => [state(j, now).end, Date.parse(j.addedOn) + 172800000])
      .filter((t) => t > now),
  )
  alarm = window.setTimeout(render, Math.min(60000, Math.max(10, next - now)))
}
if (form) {
  form.onsubmit = (e) => {
    e.preventDefault()
    update()
  }
  form.oninput = (e) => {
    clearTimeout(delay)
    if ((e.target as HTMLInputElement).name === 'q') delay = window.setTimeout(() => update(true), 180)
    else update()
  }
  form.onreset = () => {
    clearTimeout(delay)
    setTimeout(() => update())
  }
  id('more').onclick = () => {
    limit += 12
    render()
  }
  id('view').onclick = () => {
    store('view', read<string>('view', 'list') === 'list' ? 'grid' : 'list')
    render()
  }
  const previous = read<string>('filters', '')
  if (!location.search && typeof previous === 'string' && previous) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = 'Restore last filters'
    b.onclick = () => {
      history.pushState({}, '', location.pathname + '?' + new URLSearchParams(previous))
      b.remove()
      load()
    }
    form.append(b)
  }
}
load()
addEventListener('popstate', load)
for (const name of ['focus', 'pageshow']) addEventListener(name, render)
document.addEventListener('visibilitychange', render)
