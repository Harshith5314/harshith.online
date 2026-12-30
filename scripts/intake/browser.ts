// Optional headless Chromium fallback for JS-rendered public job pages.
// Still enforces HTTPS-only URLs, robots checks (via baseReader), and never bypasses logins/CAPTCHAs.
import { Hold, safeUrl, type Page, type Reader } from './network.ts'

export async function renderWithPlaywright(url: string, timeoutMs = 20_000): Promise<Page> {
  const target = safeUrl(url)
  const { chromium } = await import('playwright')
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const context = await browser.newContext({
      javaScriptEnabled: true,
      ignoreHTTPSErrors: false,
      userAgent: 'HarshithJobsBot/1.0 (public-job-verification)',
      viewport: { width: 1280, height: 800 },
    })
    const page = await context.newPage()
    await page.route('**/*', (route) => {
      const type = route.request().resourceType()
      if (['image', 'media', 'font'].includes(type)) return route.abort()
      return route.continue()
    })
    const res = await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
    await page.waitForTimeout(2000)
    const body = await page.content()
    if (/verify you are human|captcha|cloudflare turnstile|access denied|sign in to continue/i.test(body.slice(0, 5000))) {
      throw new Hold('access-challenge')
    }
    return {
      url: page.url() || target.href,
      status: res?.status() ?? 200,
      body,
      contentType: 'text/html; charset=utf-8',
    }
  } finally {
    await browser?.close().catch(() => {})
  }
}

export function createBrowserReader(base: Reader, renderer = renderWithPlaywright): Reader {
  return async (url: string): Promise<Page> => {
    const first = await base(url)
    if (first.status !== 200 || !/text\/html/i.test(first.contentType)) return first
    // Only invoke Playwright when static HTML looks like an empty/JS-rendered shell or lacks an Apply form.
    const needsJs =
      first.body.length < 4000 ||
      (!/JobPosting/i.test(first.body) && /__NEXT_DATA__|data-reactroot|id="root"|id="app"/i.test(first.body))
    if (!needsJs) return first
    try {
      return await renderer(url)
    } catch (e) {
      if (e instanceof Hold && e.code === 'access-challenge') throw e
      return first
    }
  }
}
