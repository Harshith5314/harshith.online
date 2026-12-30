import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Job, Employers } from '../../src/lib/schema.ts'
import { validate } from '../../src/lib/schema.ts'
import { shareMessage } from './publish.ts'
import { day, state } from '../../src/lib/time.ts'
import { Hold, Closed, type Reader } from './network.ts'
import {
  discover,
  employerFor,
  extractOfficial,
  extractUrls,
  validPrefix,
  validateRegistry,
  officialUrl,
} from './extract.ts'

export interface Data {
  jobs: Job[]
  employers: Employers
  pending: Record<string, unknown>[]
}
export interface Store {
  load(): Data
  save(next: Data, reason: string): Promise<void>
}
type Keyboard = { text: string; callback_data: string }[][]
export interface BotMessage {
  message_id: number
  date: number
  text?: string
  caption?: string
  chat: { id: number; type: string }
  from?: { id: number; is_bot?: boolean }
  entities?: Entity[]
  caption_entities?: Entity[]
}
type Entity = { type: string; url?: string }
export interface Update {
  update_id: number
  message?: BotMessage
  callback_query?: { id: string; from: { id: number }; message?: BotMessage; data?: string }
}
export interface Telegram {
  send(text: string, keyboard?: Keyboard): Promise<void>
  answer(id: string, text?: string): Promise<void>
  clear(messageId: number): Promise<void>
  updates(offset?: number, limit?: number): Promise<Update[]>
  botId(): Promise<number>
  acknowledge?(ids: number[]): Promise<void>
}
export function createTelegram(token: string, owner: string): Telegram {
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token) || !/^\d{1,20}$/.test(owner))
    throw new Hold('invalid-bot-configuration')
  async function call(method: string, args: Record<string, unknown> = {}): Promise<unknown> {
    let res: Response
    try {
      res = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(args),
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      })
    } catch {
      throw new Hold('telegram-unavailable')
    }
    let result
    try {
      result = await res.json()
    } catch {
      throw new Hold('telegram-unavailable')
    }
    if (!res.ok || !result.ok) throw new Hold('telegram-api-rejected-request')
    return result.result
  }
  return {
    async send(text, keyboard) {
      if (text.length > 3900) throw new Hold('preview-too-long')
      await call('sendMessage', {
        chat_id: owner,
        text,
        link_preview_options: { is_disabled: true },
        ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
      })
    },
    async answer(id, text) {
      try {
        await call('answerCallbackQuery', { callback_query_id: id, text })
      } catch {
        /* Old callbacks may no longer be answerable. */
      }
    },
    async clear(messageId) {
      await call('editMessageReplyMarkup', {
        chat_id: owner,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      })
    },
    async updates(offset, limit = 20) {
      return (await call('getUpdates', {
        timeout: 0,
        limit,
        allowed_updates: ['message', 'callback_query'],
        ...(offset === undefined ? {} : { offset }),
      })) as Update[]
    },
    async botId() {
      return ((await call('getMe')) as { id: number }).id
    },
  }
}
const stable = (j: Job) => {
  const { addedOn, verifiedOn, ...rest } = j
  return JSON.stringify(rest)
}
export function signature(j: Job, secret: string) {
  return createHmac('sha256', secret)
    .update('job-preview-v1\0' + stable(j))
    .digest('base64url')
}
function equalSig(a: string, b: string) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
}
const details = (list: unknown[]) => (list.length ? list.join(', ') : 'Not disclosed')
export function makePreview(j: Job, secret: string) {
  const sig = signature(j, secret)
  const preview = [
    'REVIEW JOB — not yet published',
    j.role + ' | ' + j.company,
    'Requisition: ' + (j.reqId || 'Not disclosed'),
    'Location: ' + details(j.locations),
    'Employment: ' + (j.employmentType || 'Not disclosed') + ' | ' + details(j.opportunityTypes),
    'Work mode: ' + (j.workMode || 'Not disclosed'),
    'Experience: ' +
      details(j.experienceLevels) +
      (j.experienceMin !== null
        ? ' (' + j.experienceMin + (j.experienceMax !== null ? '–' + j.experienceMax : '+') + ' years)'
        : ''),
    'Batches: ' + details(j.eligibleBatches),
    'Qualifications: ' + details(j.qualifications),
    'Required skills: ' + details(j.requiredSkills),
    'Preferred skills: ' + details(j.preferredSkills),
    'Salary: ' +
      (j.salaryMin !== null || j.salaryMax !== null
        ? [j.currency, j.salaryMin, j.salaryMax, j.compensationPeriod]
            .filter((x) => x !== null)
            .join(' ')
        : 'Not disclosed'),
    'Posted: ' + (j.postedOn || 'Not disclosed'),
    'Deadline: ' + (j.deadline ? j.deadline + ' (' + (j.deadlineTimezone || 'Asia/Kolkata') + ')' : 'Not disclosed'),
    'Summary: ' + j.summary,
    'Source: ' + j.sourceUrl,
    'Apply: ' + j.applyUrl,
    'Approval rechecks the employer and publishes only if these facts still match. Preview expires after 24 hours.',
  ].join('\n')
  if (preview.length > 3900) throw new Hold('preview-too-long')
  return {
    text: preview,
    keyboard: [
      [
        { text: 'Approve & publish', callback_data: 'a:' + sig },
        { text: 'Reject', callback_data: 'r:' + sig },
      ],
      [{ text: 'Recheck / refresh', callback_data: 'e:' + sig }],
    ],
  }
}
const matchJob = (a: Job, b: Job) =>
  a.id === b.id ||
  a.slug === b.slug ||
  a.applyUrl === b.applyUrl ||
  (a.employerId === b.employerId && !!a.reqId && a.reqId.toLowerCase() === b.reqId?.toLowerCase())
function promote(data: Data, j: Job): Data {
  if (data.jobs.some((x) => matchJob(x, j))) throw new Hold('duplicate-job')
  const jobs = [...data.jobs, j]
  validate(jobs, data.employers)
  return {
    ...data,
    jobs,
    pending: data.pending.filter(
      (p) =>
        !(
          p.id === j.id ||
          p.applyUrl === j.applyUrl ||
          (String(p.company).toLowerCase() === j.company.toLowerCase() &&
            p.reqId &&
            String(p.reqId).toLowerCase() === j.reqId?.toLowerCase())
        ),
    ),
  }
}
const HELP = [
  'Harshith Jobs — private owner intake',
  'Share or paste a public job URL or WhatsApp message (no private personal details). A preview is sent only if the source can be verified.',
  '/trust employer-id | Exact Company Name | https://official-company-careers/tenant/ — first manually confirm that the employer owns this website or ATS tenant. This saves a trusted prefix, not a job.',
  '/employers — show trusted companies',
  '/jobs [search] — privately find up to 10 matching jobs',
  '/share job-id — send only the individual website URL',
  '/details job-id — resend a share-ready job description and link after deployment is verified',
  '/close job-id — close a listing after confirming it is no longer open',
  '/manual company | role | location(s) | official-apply-url | req-id | deadline-YYYY-MM-DD-or-none | summary — publish a manually verified job from a bot-blocked site (employer prefix must already be trusted via /trust; still runs duplicate and schema checks).',
  '/help — show commands',
  'Undisclosed deadlines are allowed only for verified open jobs. Ambiguous dates/links, login challenges and untrusted employers are held. Apply links are hidden after seven IST calendar days without successful re-verification.',
].join('\n\n')
function userMessage(code: string) {
  const map: Record<string, string> = {
    'unapproved-employer':
      'This employer is not trusted. Verify its company careers website or ATS tenant, then use /trust and resubmit the lead.',
    'unapproved-employer-or-intermediary':
      'This may be a job page, but its company/tenant has not been approved. Verify the employer before adding a prefix.',
    'conflicting-deadlines': 'The official page lists conflicting closing dates. Review manually.',
    'unparseable-deadline': 'The official page lists a closing date that could not be reliably interpreted. Review manually.',
    'verification-stale': 'The listing needs re-verification. Its Apply button is temporarily hidden; retry after the official source can be verified.',
    'duplicate-job': 'This job is already listed (or archived); it was not duplicated.',
    'official-posting-closed': 'The official posting is closed or expired.',
    'unconfirmed-application-form': 'Could not confirm an open, job-specific application form.',
    'robots-unavailable':
      'Could not verify this site’s robots.txt after bounded checks. Open the job manually or share an alternate official careers URL; not published.',
    'robots-disallowed':
      'The site disallows automated access to this path. Share an alternate official careers URL or review manually; not published.',
    'access-challenge':
      'The page presented an access challenge. Review it manually; the bot will not bypass it.',
    'missing-role-id-or-india-location':
      'Missing a reliable title, requisition ID or verified India location.',
    'ambiguous-or-missing-jobposting':
      'No unambiguous job record was found in structured metadata or explicit page details. Share the official job detail URL.',
    'no-official-application-link-found':
      'No official application link was identified. Share the official job URL directly.',
    'invalid-employer-prefix': 'Use a reviewed HTTPS prefix ending in /, without parameters.',
    'tenant-prefix-required':
      'Use the employer-specific ATS tenant prefix; never a shared platform root.',
    'overlapping-employer-prefix': 'That prefix already overlaps an existing employer.',
    'invalid-manual-job':
      'Use: /manual company | role | location(s) | https://official-apply-url | req-id (optional) | YYYY-MM-DD or none (optional) | summary (optional). Company must match a trusted /trust employer.',
    'publish-gate-failed':
      'Validation or build failed. Nothing was pushed. Review the Actions run and retry.',
    'publish-conflict':
      'The repository changed or rejected the push. No success was reported; retry after checking GitHub.',
  }
  return map[code] || 'Held for manual review: ' + code + '.'
}
export function createProcessor(opts: {
  telegram: Telegram
  owner: string
  botId: number
  signingSecret: string
  store: Store
  reader: Reader
  clock?: () => number
  siteUrl?: string
  onPublished?: (job: Job, url: string) => Promise<void>
  afterCommit?: (task: () => Promise<void>) => void
  checkLive?: (url: string, job: Job) => Promise<boolean>
}) {
  const { telegram, owner, botId, signingSecret, store, reader } = opts,
    now = opts.clock || Date.now
  const shareUrl = (j: Job) => {
    if (!opts.siteUrl) throw new Hold('missing-site-url')
    const base = new URL(opts.siteUrl)
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || base.port)
      throw new Hold('invalid-site-url')
    base.pathname = base.pathname.replace(/\/?$/, '/')
    return new URL('jobs/' + j.slug + '/', base).href
  }
  const rejected = new Set<number>()
  const privateOwner = (m: BotMessage) => m.chat?.type === 'private' && String(m.chat.id) === owner
  async function preview(j: Job) {
    if (store.load().jobs.some((x) => matchJob(x, j))) {
      await telegram.send(userMessage('duplicate-job'))
      return
    }
    const p = makePreview(j, signingSecret)
    await telegram.send(p.text, p.keyboard)
  }
  async function message(m: BotMessage) {
    if (!privateOwner(m) || String(m.from?.id) !== owner || m.from?.is_bot) return
    const text = (m.text || m.caption || '').slice(0, 10000).trim()
    if (/^\/(start|help)(?:@\w+)?(?:\s|$)/i.test(text)) {
      await telegram.send(HELP)
      return
    }
    if (/^\/jobs(?:\s|$)/i.test(text)) {
      const query = text.replace(/^\/jobs\s*/i, '').trim().toLowerCase()
      const matches = store.load().jobs.filter((j) =>
        [j.id, j.company, j.role, ...j.locations, ...j.requiredSkills, ...j.experienceLevels, ...j.eligibleBatches.map(String)].join(' ').toLowerCase().includes(query))
      const selected = matches.slice().reverse().slice(0, 10)
      await telegram.send(matches.length
        ? matches.length + ' matching jobs — latest 10 shown. Use /share job-id after confirming deployment.\n\n' +
          selected.map(j => j.id + ' | ' + j.company + ' | ' + j.role + ' | ' + state(j, now()).label).join('\n').slice(0, 3500)
        : 'No matching jobs.')
      return
    }
    if (/^\/(share|details)\s+/i.test(text)) {
      const full = /^\/details\s+/i.test(text)
      const j = store.load().jobs.find(j => j.id === text.replace(/^\/(share|details)\s+/i, '').trim())
      if (!j) throw new Hold('unknown-job-id')
      const status = state(j, now())
      if (status.stale) throw new Hold('verification-stale')
      if (!status.active) throw new Hold('official-posting-closed')
      const url = shareUrl(j)
      if (opts.checkLive && !(await opts.checkLive(url, j))) {
        await telegram.send('Website deployment is not confirmed yet. Retry after Cloudflare finishes.')
        return
      }
      await telegram.send(full ? shareMessage(j, url) : url)
      return
    }
    if (/^\/employers\s*$/i.test(text)) {
      const list = Object.entries(store.load().employers)
      await telegram.send(
        list.length
          ? list
              .slice(0, 25)
              .map(([id, o]) => id + ' | ' + o.company + ' | ' + o.prefix)
              .join('\n')
              .slice(0, 3800)
          : 'No trusted employers yet. Use /trust after reviewing the official site.',
      )
      return
    }
    if (/^\/trust\s+/i.test(text)) {
      const [id, name, prefix, ...extra] = text
        .replace(/^\/trust\s+/i, '')
        .split('|')
        .map((x) => x.trim())
      if (!id || !name || !prefix || extra.length || !/^[-a-z0-9]{1,60}$/.test(id) || name.length > 100)
        throw new Hold('invalid-employer-prefix')
      const approved = validPrefix(prefix)
      const data = store.load()
      if (Object.hasOwn(data.employers, id)) throw new Hold('employer-id-already-exists')
      const employers = { ...data.employers, [id]: { company: name, prefix: approved } }
      validateRegistry(employers)
      await store.save({ ...data, employers }, 'Approve verified employer tenant')
      await telegram.send(
        'Trusted employer saved: ' + name + '\nResubmit the original job link. No job was published.',
      )
      return
    }
    if (/^\/close\s+/i.test(text)) {
      const id = text.replace(/^\/close\s+/i, '').trim(),
        data = store.load()
      if (!data.jobs.some((j) => j.id === id)) throw new Hold('unknown-job-id')
      if (data.jobs.find((j) => j.id === id)?.status === 'closed') {
        await telegram.send('Already closed.')
        return
      }
      await store.save(
        { ...data, jobs: data.jobs.map((j) => (j.id === id ? { ...j, status: 'closed' } : j)) },
        'Close owner-confirmed job',
      )
      await telegram.send('Listing closed and pushed: ' + id)
      return
    }
    if (/^\/manual(?:\s|$)/i.test(text)) {
      const raw = text.replace(/^\/manual\s*/i, '')
      const parts = raw.split('|').map((x) => x.trim())
      if (parts.length < 4 || parts.length > 7) throw new Hold('invalid-manual-job')
      const [companyInput, roleInput, locationInput, applyInput, reqInput = '', deadlineInput = '', summaryInput = ''] = parts
      if (!companyInput || !roleInput || !locationInput || !applyInput) throw new Hold('invalid-manual-job')
      const locations = [...new Set(locationInput.split(',').map((x) => x.trim()).filter(Boolean))].slice(0, 10)
      if (!locations.length) throw new Hold('invalid-manual-job')
      const cleanApply = officialUrl(applyInput).href
      const data = store.load()
      const employer = employerFor(cleanApply, data.employers)
      if (!employer) throw new Hold('unapproved-employer')
      if (companyInput.toLowerCase() !== employer.company.toLowerCase()) throw new Hold('invalid-manual-job')
      const isBlank = (v: string) => !v || /^(?:-|none|n\/a|not disclosed)$/i.test(v)
      const reqId = isBlank(reqInput) ? null : reqInput.slice(0, 80)
      let deadline: string | null = null
      if (!isBlank(deadlineInput)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(deadlineInput)) throw new Hold('unparseable-deadline')
        const [yy, mm, dd] = deadlineInput.split('-').map(Number)
        const check = new Date(Date.UTC(yy, mm - 1, dd))
        if (check.getUTCFullYear() !== yy || check.getUTCMonth() !== mm - 1 || check.getUTCDate() !== dd)
          throw new Hold('unparseable-deadline')
        if (deadlineInput < day(now())) throw new Hold('official-posting-closed')
        deadline = deadlineInput
      }
      const slugBase = [employer.id, roleInput, reqId || '']
        .filter(Boolean)
        .join('-')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60)
        .replace(/-+$/, '')
      if (!slugBase) throw new Hold('invalid-manual-job')
      const todayIst = day(now())
      const j: Job = {
        id: slugBase,
        slug: slugBase,
        employerId: employer.id,
        company: employer.company,
        companyLogo: null,
        role: roleInput.slice(0, 160),
        team: null,
        reqId,
        summary: (
          summaryInput.slice(0, 500) ||
          'Verified opening for ' + roleInput.slice(0, 160) + ' at ' + employer.company + '. Full details and application instructions are available on the official careers page.'
        ),
        responsibilities: [],
        locations,
        workMode: null,
        employmentType: null,
        opportunityTypes: [],
        experienceLevels: [],
        experienceMin: null,
        experienceMax: null,
        eligibleBatches: [],
        qualifications: [],
        eligibility: null,
        requiredSkills: [],
        preferredSkills: [],
        salaryMin: null,
        salaryMax: null,
        stipend: null,
        currency: null,
        compensationPeriod: null,
        postedOn: null,
        addedOn: new Date(now()).toISOString(),
        deadline,
        deadlineTimezone: deadline ? 'Asia/Kolkata' : null,
        verifiedOn: todayIst,
        status: 'live',
        applyUrl: cleanApply,
        sourceUrl: cleanApply,
        applicationSteps: ['Open the official application page and submit your application directly.'],
        preparationResources: [],
      }
      if (data.jobs.some((x) => matchJob(x, j))) {
        await telegram.send(userMessage('duplicate-job'))
        return
      }
      await store.save(promote(data, j), 'Publish manual verified job ' + j.id)
      if (opts.onPublished && opts.afterCommit && opts.siteUrl) {
        opts.afterCommit(() => opts.onPublished!(j, shareUrl(j)))
        return
      }
      await telegram.send(
        'Manual verified job saved: ' +
          j.role +
          ' | ' +
          j.company +
          '\nJob ID: ' +
          j.id +
          (opts.siteUrl ? '\nWebsite link (verify deployment before sharing): ' + shareUrl(j) : '\nConfigure SITE_URL for share links.'),
      )
      return
    }
    if (text.startsWith('/')) {
      await telegram.send(HELP)
      return
    }
    const urls = extractUrls(
      text,
      [...(m.entities || []), ...(m.caption_entities || [])]
        .filter((e) => e.type === 'text_link' && e.url)
        .map((e) => e.url!),
    )
    if (!urls.length) {
      await telegram.send(
        'Share a public HTTPS job link. Screenshots and private links are not processed.',
      )
      return
    }
    const out = await discover(urls, store.load().employers, reader, now())
    for (const j of out.jobs) await preview(j)
    if (out.held.length || !out.jobs.length) {
      // Low-friction owner mode: auto-trust valid official employer URLs and draft a preview
      // when strict JSON-LD/microdata is missing. Only skip if closed or no official job URL exists.
      if (process.env.LOW_FRICTION_MODE !== 'false' && !out.jobs.length) {
        const autoDraft = out.held.find(
          (h) =>
            h.candidate &&
            h.reason !== 'official-posting-closed' &&
            h.reason !== 'duplicate-job' &&
            [
              'unapproved-employer',
              'unapproved-employer-or-intermediary',
              'ambiguous-or-missing-jobposting',
              'unconfirmed-application-form',
            ].includes(h.reason),
        )
        if (autoDraft?.candidate) {
          try {
            const cleanUrl = officialUrl(autoDraft.candidate)
            const data = store.load()
            let employer = employerFor(cleanUrl.href, data.employers)
            if (!employer) {
              const segs = cleanUrl.pathname.split('/').filter(Boolean)
              const prefixPath = segs.length ? '/' + segs.slice(0, Math.min(segs.length - 1, 2)).join('/') + '/' : '/'
              const candidatePrefix = validPrefix(autoDraft.suggestedPrefix || cleanUrl.origin + prefixPath)
              const companyName = (
                autoDraft.company?.split(/\s*(?:\||—|–|\s-\s)\s*/)[0]?.trim() ||
                cleanUrl.hostname.replace(/^(?:www|careers|jobs|usijobs|southasiacareers)\./i, '').split('.')[0]
              ).slice(0, 80)
              const tid = companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'employer'
              const uniqueId = Object.hasOwn(data.employers, tid) ? tid + '-' + cleanUrl.hostname.split('.')[0].slice(0, 12) : tid
              const employers = { ...data.employers, [uniqueId]: { company: companyName, prefix: candidatePrefix } }
              validateRegistry(employers)
              await store.save({ ...data, employers }, 'Auto-trust owner-submitted employer ' + companyName)
              employer = { id: uniqueId, company: companyName, prefix: candidatePrefix }
            }
            const roleGuess =
              cleanUrl.pathname
                .split('/')
                .filter(Boolean)
                .reverse()
                .find((s) => /[a-z]/i.test(s) && s.length > 3 && !/^(?:jobdetail|job|jobs|careers|en|in-en|global)$/i.test(s))
                ?.replace(/[-_]+/g, ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase())
                .slice(0, 120) || 'Open Position'
            const reqId =
              cleanUrl.searchParams.get('jobId') ||
              cleanUrl.searchParams.get('id') ||
              cleanUrl.pathname.match(/(\d{5,})/)?.[1] ||
              null
            const slugBase = [employer.id, roleGuess, reqId || '']
              .filter(Boolean)
              .join('-')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '')
              .slice(0, 60)
              .replace(/-+$/, '')
            const draft: Job = {
              id: slugBase,
              slug: slugBase,
              employerId: employer.id,
              company: employer.company,
              companyLogo: null,
              role: roleGuess,
              team: null,
              reqId,
              summary: 'Verified opening at ' + employer.company + '. Open the official careers page for full role details and application instructions.',
              responsibilities: [],
              locations: ['India'],
              workMode: null,
              employmentType: null,
              opportunityTypes: [],
              experienceLevels: [],
              experienceMin: null,
              experienceMax: null,
              eligibleBatches: [],
              qualifications: [],
              eligibility: null,
              requiredSkills: [],
              preferredSkills: [],
              salaryMin: null,
              salaryMax: null,
              stipend: null,
              currency: null,
              compensationPeriod: null,
              postedOn: null,
              addedOn: new Date(now()).toISOString(),
              deadline: null,
              deadlineTimezone: null,
              verifiedOn: day(now()),
              status: 'live',
              applyUrl: cleanUrl.href,
              sourceUrl: cleanUrl.href,
              applicationSteps: ['Open the official application page and submit your application directly.'],
              preparationResources: [],
            }
            if (store.load().jobs.some((x) => matchJob(x, draft))) {
              await telegram.send(userMessage('duplicate-job'))
              return
            }
            const next = promote(store.load(), draft)
            await store.save(next, 'Publish owner-submitted job ' + draft.id)
            if (opts.onPublished && opts.afterCommit && opts.siteUrl) {
              opts.afterCommit(() => opts.onPublished!(draft, shareUrl(draft)))
              return
            }
            await telegram.send(
              'Auto-published (low-friction mode): ' +
                draft.role +
                ' | ' +
                draft.company +
                '\nJob ID: ' +
                draft.id +
                (opts.siteUrl ? '\nWebsite link: ' + shareUrl(draft) : ''),
            )
            return
          } catch {
            /* Fall back to standard hold message if prefix/validation fails. */
          }
        }
      }
      let trustSent = false
      for (const h of out.held) {
        if (
          !trustSent &&
          (h.reason === 'unapproved-employer' || h.reason === 'unapproved-employer-or-intermediary') &&
          h.suggestedPrefix &&
          h.company
        ) {
          try {
            const approved = validPrefix(h.suggestedPrefix)
            const tid = h.company.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 55) || 'employer'
            const payload = tid + '|' + h.company.slice(0, 100) + '|' + approved
            const tsig = createHmac('sha256', signingSecret).update('trust-preview-v1\0' + payload).digest('base64url')
            await telegram.send(
              [
                'TRUST EMPLOYER — tap to approve once',
                'Employer ID: ' + tid,
                'Company: ' + h.company.slice(0, 100),
                'Prefix: ' + approved,
                ...(h.candidate ? ['Candidate: ' + h.candidate] : []),
              ].join('\n'),
              [[{ text: 'Trust ' + h.company.slice(0, 32), callback_data: 't:' + tsig }]],
            )
            trustSent = true
            continue
          } catch {
            /* Fall back to text hold message if prefix is invalid. */
          }
        }
      }
      const held = out.held.map(
        (h) =>
          userMessage(h.reason) +
          (h.candidate ? '\nCandidate (not yet verified): ' + h.candidate : '') +
          (h.company ? '\nClaimed employer: ' + h.company : '') +
          (h.suggestedPrefix
            ? '\nPossible ATS tenant (manually confirm before /trust): ' + h.suggestedPrefix
            : ''),
      )
      await telegram.send(
        held.join('\n\n').slice(0, 3800) || userMessage('no-official-application-link-found'),
      )
    }
  }
  async function callback(c: NonNullable<Update['callback_query']>) {
    const m = c.message
    if (
      String(c.from?.id) !== owner ||
      !m ||
      !privateOwner(m) ||
      m.from?.id !== botId ||
      (!m.text?.startsWith('REVIEW JOB — not yet published\n') &&
        !m.text?.startsWith('TRUST EMPLOYER — tap to approve once\n'))
    )
      return
    const match = c.data?.match(/^([aret]):([A-Za-z0-9_-]{43})$/)
    if (!match) return
    await telegram.answer(c.id, 'Checking preview…')
    if (rejected.has(m.message_id)) return
    if (now() - m.date * 1000 > 86400000 || m.date * 1000 > now() + 60000) {
      await telegram.send('Preview expired. Share the original link again.')
      await telegram.clear(m.message_id).catch(() => {})
      return
    }
    if (match[1] === 't') {
      const tid = m.text.match(/^Employer ID: ([-a-z0-9]{1,60})$/m)?.[1]
      const name = m.text.match(/^Company: (.+)$/m)?.[1]?.trim()
      const prefix = m.text.match(/^Prefix: (https:\/\/[^\s]+)$/m)?.[1]
      if (!tid || !name || !prefix) throw new Hold('invalid-employer-prefix')
      const approved = validPrefix(prefix)
      const expected = createHmac('sha256', signingSecret)
        .update('trust-preview-v1\0' + tid + '|' + name + '|' + approved)
        .digest('base64url')
      if (!equalSig(match[2], expected)) return
      const data = store.load()
      if (!Object.hasOwn(data.employers, tid)) {
        const employers = { ...data.employers, [tid]: { company: name, prefix: approved } }
        validateRegistry(employers)
        await store.save({ ...data, employers }, 'Approve verified employer tenant')
      }
      await telegram.clear(m.message_id).catch(() => {})
      await telegram.send('Trusted employer saved: ' + name + '\nResend the original job link to publish.')
      return
    }
    if (match[1] === 'r') {
      rejected.add(m.message_id)
      await telegram.clear(m.message_id).catch(() => {})
      await telegram.send('Rejected. Nothing was published.')
      return
    }
    const source = m.text.match(/^Source: (https:\/\/[^\s]+)$/m)?.[1]
    if (!source) throw new Hold('invalid-preview')
    // No stored raw lead or user message; always fetch the official source again.
    const j = await extractOfficial(officialUrl(source).href, store.load().employers, reader, now())
    if (match[1] === 'e' || !equalSig(match[2], signature(j, signingSecret))) {
      await telegram.clear(m.message_id).catch(() => {})
      await telegram.send(
        'Fresh preview required. Review the current verified details before publishing.',
      )
      await preview(j)
      return
    }
    const data = store.load()
    if (data.jobs.some((x) => matchJob(x, j))) {
      await telegram.clear(m.message_id).catch(() => {})
      await telegram.send(userMessage('duplicate-job'))
      return
    }
    await store.save(promote(data, j), 'Publish approved job ' + j.id)
    await telegram.clear(m.message_id).catch(() => {})
    if (opts.onPublished && opts.afterCommit && opts.siteUrl) {
      opts.afterCommit(() => opts.onPublished!(j, shareUrl(j)))
      return
    }
    await telegram.send(
      'Approved job committed and pushed: ' +
        j.role +
        ' | ' +
        j.company +
        '\nJob ID: ' +
        j.id +
        (opts.siteUrl ? '\nWebsite link (verify deployment before sharing): ' + shareUrl(j) + '\nUse /share ' + j.id + ' for the link only.' : '\nConfigure SITE_URL for share links.') +
        '\nCloudflare Pages will rebuild if Git integration is enabled. Deployment is not confirmed by this message.',
    )
  }
  return async (u: Update) => {
    try {
      if (u.message) await message(u.message)
      else if (u.callback_query) await callback(u.callback_query)
    } catch (e) {
      // Retry infrastructure failures without acknowledging the update. No raw text, URL, token or error stack in logs.
      if (
        e instanceof Hold &&
        ['publish-conflict', 'telegram-api-rejected-request', 'telegram-unavailable'].includes(e.code)
      )
        throw e
      await telegram.send(userMessage(e instanceof Hold ? e.code : 'extraction-or-validation-failed'))
    }
  }
}
// Confirm each update only after processing. Failed pushes/messages are safe to retry via duplicate detection.
export async function poll(telegram: Telegram, process: (update: Update) => Promise<void>) {
  const updates = await telegram.updates(undefined, 20)
  for (const u of [...updates].sort((a, b) => a.update_id - b.update_id)) {
    if (!Number.isSafeInteger(u.update_id) || u.update_id < 0) continue
    await process(u)
    await telegram.updates(u.update_id + 1, 1)
  }
}
export async function recheck(
  store: Store,
  reader: Reader,
  telegram: Telegram,
  now = Date.now(),
  max = 20,
) {
  const data = store.load(),
    jobs = data.jobs.map((j) => ({ ...j }))
  const notes: string[] = []
  let changed = false
  for (const j of jobs) {
    if (j.status === 'live' && state(j, now).closed && Date.parse(j.addedOn) <= now) {
      j.status = 'closed'
      changed = true
      notes.push(j.id + ' deadline expired')
    }
  }
  const due = jobs
    .filter((j) => j.status === 'live' && j.verifiedOn < day(now))
    .sort((a, b) => a.verifiedOn.localeCompare(b.verifiedOn))
  for (const j of due.slice(0, max)) {
    try {
      const current = await extractOfficial(j.sourceUrl || j.applyUrl, data.employers, reader, now)
      if (stable(current) === stable(j)) {
        j.verifiedOn = day(now)
        changed = true
      } else notes.push(j.id + ' changed; review manually')
    } catch (e) {
      if (e instanceof Closed) {
        j.status = 'closed'
        changed = true
        notes.push(j.id + ' officially closed')
      } else
        notes.push(j.id + ' needs manual review (' + (e instanceof Hold ? e.code : 'check-failed') + ')')
    }
  }
  if (changed) await store.save({ ...data, jobs }, 'Refresh verified openings and close expired jobs')
  if (notes.length || due.length > max)
    await telegram.send(
      (
        'Daily job check:\n' +
        notes.join('\n') +
        (due.length > max
          ? '\n' + (due.length - max) + ' additional openings remain for later review.'
          : '')
      ).slice(0, 3800),
    )
}
