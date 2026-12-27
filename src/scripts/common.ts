import { href, base } from '../lib/links'
import { read, store, notice, parseKeys } from '../lib/storage'
import { state, type Dates } from '../lib/time'
const el = <T extends HTMLElement = HTMLElement>(s: string) => document.getElementById(s) as T
const all = (s: string) => Array.from(document.querySelectorAll<HTMLElement>(s))
const items: { name: string; path: string; text: string; key?: string; dates?: Dates }[] = JSON.parse(
  el('results').dataset.items!,
)
const known = new Set(items.flatMap((x) => (x.key ? [x.key] : [])))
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
if (current?.dates && current.key) {
  recent = [current.key, ...recent.filter((k) => k !== current.key)].slice(0, 10)
  store('recent', recent)
}
const input = el<HTMLInputElement>('query')
function links(target: string, keys?: string[]) {
  const box = el(target)
  if (!box) return
  box.replaceChildren()
  const entries = keys
    ? keys.map((k) => items.find((i) => i.key === k)!)
    : items.filter((x) =>
        (x.name + ' ' + x.text).toLowerCase().includes(input.value.trim().toLowerCase()),
      )
  for (const x of entries) {
    const closed = x.dates && !state(x.dates, Date.now()).active
    if (!keys && closed) continue
    const a = document.createElement('a')
    a.href = href(x.path)
    a.textContent = x.name + (closed ? ' · Closed' : '')
    box.append(a)
  }
  if (!box.childElementCount) box.textContent = keys ? 'Nothing here yet.' : 'No results found.'
}
function refresh() {
  if (el('total').textContent !== String(saved.length)) el('total').textContent = String(saved.length)
  all('[data-save]').forEach((b) =>
    b.setAttribute('aria-pressed', String(saved.includes(b.dataset.save!))),
  )
  all('[data-saved-card]').forEach((b) => (b.hidden = !saved.includes(b.dataset.savedCard!)))
  links('recent', recent)
  if (el<HTMLDialogElement>('finder').open) links('results')
  if (el('savedEmpty')) el('savedEmpty').hidden = !!saved.length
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
  if (dialog) {
    el<HTMLDialogElement>(dialog).showModal()
    if (dialog === 'finder') {
      links('results')
      input.focus()
    }
  }
  if (b.classList.contains('close')) b.closest('dialog')!.close()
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
  if (b.hasAttribute('data-code')) {
    try {
      await navigator.clipboard.writeText(b.nextElementSibling!.textContent!)
      notice('Code copied')
    } catch {
      notice('Select the code to copy it.')
    }
  }
})
input.oninput = () => links('results')
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && el<HTMLDialogElement>('finder').open) {
    e.preventDefault()
    el<HTMLDialogElement>('finder').close()
    return
  }
  if (
    e.key === '/' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !document.querySelector('dialog[open]') &&
    !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement!.tagName)
  ) {
    e.preventDefault()
    document.querySelector<HTMLButtonElement>('[data-dialog="finder"]')!.click()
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
el('rail')
  ?.querySelector('button')
  ?.addEventListener('click', (e) =>
    (e.currentTarget as HTMLElement).setAttribute(
      'aria-expanded',
      String(!el('rail').classList.toggle('compact')),
    ),
  )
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
  if (confirm('Clear bookmarks, resume, history, reading progress and preferences on this device?')) {
    try {
      for (const k of Object.keys(localStorage))
        if (
          ['theme', 'saved', 'resume', 'recent', 'view', 'filters'].includes(k) ||
          k.startsWith('progress:')
        )
          localStorage.removeItem(k)
    } catch {}
    location.reload()
  }
})
all('pre').forEach((pre) => {
  const b = document.createElement('button')
  b.dataset.code = ''
  b.textContent = 'Copy code'
  pre.before(b)
})
const progress = el<HTMLProgressElement>('progress')
if (progress) {
  const key = 'progress:' + location.pathname
  progress.value = read(key, 0)
  addEventListener(
    'scroll',
    () => {
      progress.value = Math.round(
        (100 * scrollY) / Math.max(1, document.documentElement.scrollHeight - innerHeight),
      )
      store(key, progress.value)
    },
    { passive: true },
  )
}
refresh()
addEventListener('pageshow', () => {
  saved = list('saved')
  refresh()
})
document.addEventListener('visibilitychange', refresh)
setInterval(refresh, 30000)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register(base + 'sw.js').catch(() => notice('Offline mode unavailable'))
