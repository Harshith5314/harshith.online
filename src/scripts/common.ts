import { notice } from '../lib/storage'
import { base } from '../lib/links'
document.addEventListener('click', async (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-share]')
  if (!b?.dataset.share) return
  const url = b.dataset.share
  try {
    if (navigator.share && !b.hasAttribute('data-copy')) await navigator.share({ url })
    else {
      await navigator.clipboard.writeText(url)
      notice('Link copied')
    }
  } catch (err) {
    if ((err as Error).name !== 'AbortError') prompt('Copy this link', url)
  }
})
const theme = document.getElementById('theme')!
function themeLabel() {
  theme.title = 'Theme • ' + (document.documentElement.dataset.theme || 'system')
  theme.setAttribute('aria-label', theme.title + ' · Change theme')
}
themeLabel()
theme.onclick = () => {
  const next = ({ dark: 'light', light: 'system', system: 'dark' } as Record<string, string>)[
    document.documentElement.dataset.theme || 'system'
  ] || 'system'
  document.documentElement.dataset.theme = next
  try { localStorage.setItem('theme', next) } catch {}
  themeLabel()
  notice(theme.title)
}
// Retire the old directory service worker and its caches, without touching unrelated caches.
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.getRegistration(base).then(r => r?.update()).catch(() => {})
