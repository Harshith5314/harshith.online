import { href, base } from '../lib/links'
import { read, store, notice, parseKeys } from '../lib/storage'
import { state, type Dates } from '../lib/time'
const el = <T extends HTMLElement = HTMLElement>(s: string) => document.getElementById(s) as T
const all = (s: string) => Array.from(document.querySelectorAll<HTMLElement>(s))
const items: { name: string; path: string; key: string; dates: Dates }[] = JSON.parse(
  document.body.dataset.jobs!,
)
const known = new Set(items.map((x) => x.key))
function list(k: string) {
  try {
    return parseKeys(read(k, []), known)
  } catch {
    return []
  }
}
let saved = list('saved'),
  recent = list('recent')
const current = items.find((x) => x.path === document.body.dataset.path)
if (current) {
  recent = [current.key, ...recent.filter((k) => k !== current.key)].slice(0, 10)
  store('recent', recent)
}
function refresh() {
  el('total').textContent = String(saved.length)
  all('[data-save]').forEach((b) =>
    b.setAttribute('aria-pressed', String(saved.includes(b.dataset.save!))),
  )
  all('[data-saved-card]').forEach((b) => (b.hidden = !saved.includes(b.dataset.savedCard!)))
  if (el('savedEmpty')) el('savedEmpty').hidden = !!saved.length
  const box = el('recent')
  if (!box) return
  box.replaceChildren()
  for (const key of recent) {
    const x = items.find((i) => i.key === key)!
    const a = document.createElement('a')
    a.href = href(x.path)
    a.textContent = x.name + (state(x.dates, Date.now()).active ? '' : ' · Closed')
    box.append(a)
  }
  if (!box.childElementCount) box.textContent = 'Nothing here yet.'
}
function persist() {
  if (!store('saved', saved)) notice('Storage unavailable. Changes last for this page only.')
  refresh()
}
document.addEventListener('click', async (e) => {
  const b = (e.target as Element).closest('button')
  if (!b) return
  const { save, dialog, share } = b.dataset
  if (save) {
    saved = saved.includes(save) ? saved.filter((k) => k !== save) : [...saved, save]
    persist()
  }
  if (dialog) el<HTMLDialogElement>(dialog).showModal()
  if (b.classList.contains('close')) b.closest('dialog')?.close()
  if (share) {
    const u = new URL(share, location.origin).href
    try {
      if (navigator.share && !b.hasAttribute('data-copy')) await navigator.share({ url: u })
      else {
        await navigator.clipboard.writeText(u)
        notice('Link copied')
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') prompt('Copy this link', u)
    }
  }
})
const theme = el('theme')
function themeLabel() {
  theme.title = 'Theme • ' + (document.documentElement.dataset.theme || 'system')
  theme.setAttribute('aria-label', theme.title + ' · Change theme')
}
themeLabel()
theme.onclick = () => {
  const next =
    ({ dark: 'light', light: 'system', system: 'dark' } as Record<string, string>)[
      document.documentElement.dataset.theme || 'system'
    ] || 'system'
  document.documentElement.dataset.theme = next
  try {
    localStorage.setItem('theme', next)
  } catch {}
  themeLabel()
  notice(theme.title)
}
el('export')?.addEventListener('click', () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ version: 1, ids: saved })], { type: 'application/json' }),
  )
  a.download = 'bookmarks.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
})
el('import')?.addEventListener('change', async (e) => {
  const field = e.target as HTMLInputElement,
    file = field.files?.[0]
  if (!file) return
  try {
    if (file.size > 500000) throw Error()
    const obj = JSON.parse(await file.text())
    if (obj.version !== 1) throw Error()
    saved = parseKeys([...saved, ...parseKeys(obj.ids, known)], known)
    persist()
    notice('Imported available bookmarks')
  } catch {
    notice('Invalid or oversized bookmark file.')
  }
  field.value = ''
})
el('clear')?.addEventListener('click', () => {
  if (confirm('Clear bookmarks, recently viewed jobs and job filters on this device?')) {
    try {
      for (const key of ['saved', 'recent', 'filters', 'view']) localStorage.removeItem(key)
    } catch {}
    saved = []
    recent = []
    store('saved', saved)
    store('recent', recent)
    store('filters', '')
    refresh()
  }
})
refresh()
addEventListener('pageshow', () => {
  saved = list('saved')
  refresh()
})
document.addEventListener('visibilitychange', refresh)
setInterval(refresh, 30000)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register(base + 'sw.js').catch(() => notice('Offline mode unavailable'))
