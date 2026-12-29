import { parse } from 'parse5'
import type { Job } from '../../src/lib/schema.ts'
import { jobMarker } from '../../src/lib/job-marker.ts'
import type { Telegram } from './bot.ts'

// No redirect following, no unbounded body and no trust in HTTP 200 alone.
export async function hasLiveJob(url: string, job: Job, request = fetch): Promise<boolean> {
  try {
    const res = await request(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (!res.ok || !res.headers.get('content-type')?.includes('text/html') || !res.body) return false
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let text = '', size = 0
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.length
      if (size > 1024 * 1024) { await reader.cancel(); return false }
      text += decoder.decode(chunk.value, { stream: true })
    }
    text += decoder.decode()
    const doc = parse(text)
    const html = doc.childNodes.find(node => node.nodeName === 'html')
    if (!html || !('childNodes' in html)) return false
    const head = html.childNodes.find(node => node.nodeName === 'head')
    if (!head || !('childNodes' in head)) return false
    return head.childNodes.some(node => 'attrs' in node && node.nodeName === 'meta' &&
      node.attrs.some(a => a.name === 'name' && a.value === 'harshith-job-fingerprint') &&
      node.attrs.some(a => a.name === 'content' && a.value === jobMarker(job)))
  } catch { return false }
}

export function shareMessage(job: Job, url: string) {
  const list = (items: (string | number)[]) => items.join(', ') || 'Not disclosed'
  const brief = job.summary.slice(0, 900)
  // Bounded fields; full verified details are on the individual page.
  const lines = [
    '✅ Job published successfully',
    'Company: ' + job.company,
    'Role: ' + job.role,
    'Location: ' + list(job.locations).slice(0, 300),
    'Employment: ' + (job.employmentType || 'Not disclosed'),
    'Experience: ' + list(job.experienceLevels) + (job.experienceMin !== null ? ' (' + job.experienceMin + (job.experienceMax !== null ? '–' + job.experienceMax : '+') + ' years)' : ''),
    'Eligible batches: ' + list(job.eligibleBatches),
    'Qualifications: ' + list(job.qualifications).slice(0, 300),
    'Skills: ' + list(job.requiredSkills).slice(0, 350),
    'Deadline: ' + (job.deadline || 'Not disclosed'),
    'Job description: ' + brief,
  ]
  return lines.join('\n').slice(0, 3300) + '\n\nApply here: ' + url
}

export function createPublicationNotifier(telegram: Telegram, check = hasLiveJob, clock = Date.now, pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))) {
  let deadline: number | undefined
  return async (job: Job, url: string) => {
    // Global batch wait budget (not per job). Keep GitHub run bounded.
    deadline ??= clock() + 150_000
    await telegram.send('Approved and saved: ' + job.role + ' | ' + job.company + '. Waiting for the website deployment.')
    do {
      if (await check(url, job)) {
        await telegram.send(shareMessage(job, url))
        return
      }
      if (clock() + 5000 > deadline) break
      await pause(5000)
    } while (clock() < deadline)
    await telegram.send('Job saved, but live deployment not confirmed yet. Use /details ' + job.id + ' after deployment completes. No live link was claimed.')
  }
}
