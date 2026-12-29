# Owner-only job intake automation

The static site publishes individual job links only. A separate, event-based GitHub Actions workflow reads an owner-only Telegram bot, resolves a public job lead, verifies an official employer posting and application form, creates a structured draft, and publishes only after owner approval. No paid model, server, database, or WhatsApp account scraping is needed.

**The workflow runs only on main when JOB_BOT_ENABLED is true.** The website has been deployed independently. The batching implementation is tested locally with isolated fixtures, not a real Telegram bot or deployment triggered by the bot.

## How the flow works

1. Copy the public link or share a public WhatsApp job message into your Telegram bot. Text and hidden embedded HTTPS links are supported; photos, documents, private groups and unrelated personal details are not processed.
2. The scheduled workflow polls at 08:00, 09:00, 11:00, 12:00, 13:00, 15:00, 17:00, 18:00, 19:00, 20:00, 21:00, 22:00, 23:00 and 00:00 IST (14 slots/day). Messages between scheduled slots wait for the next poll. Midnight belongs to the next IST calendar day. Manual Run workflow cannot publish outside these selected hours or bypass the publication cap. At most 20 updates are processed per run. GitHub may delay or skip scheduled runs and may disable schedules after 60 days of inactivity. Telegram retains unreceived updates for no more than 24 hours; do not rely on this as a permanent queue.
3. The resolver visits at most 12 distinct lead/link pages (maximum depth 2, up to 5 initial URLs) and follows bounded redirects. It reads HTML JobPosting JSON-LD, schema.org JobPosting microdata, or strictly explicit visible job details (one heading, employer, requisition ID and India location); it also supports matching public Lever/Greenhouse GET endpoints. The resolver recognizes Apply/Join links, declarative button URLs and job-shaped paths on intermediary pages, even without “Apply” text. All links are untrusted until verified. A separate application page must confirm the same employer, role, requisition, India location and an actual form. It never submits an application. The owner must first confirm an employer's specific hiring prefix. JavaScript-only pages are not executed; they are held if public HTML or the supported public APIs cannot establish the job and application.
4. Verified facts populate the existing jobs.json fields and private Telegram search. Unknown salary, eligibility, work arrangement and experience stay null; unknown skills and batches stay empty. The description is an original concise factual summary and the full details are available from the employer. Only confirmed open India roles are eligible. Undisclosed deadlines are null and display Not disclosed; unparseable/conflicting deadlines, unclear IDs, ambiguous listings, robots restrictions, challenges and inaccessible applications are held privately in the bot.
5. In Telegram, tap **Approve & publish**, **Reject**, or **Recheck / refresh**. Approving re-fetches the official source and compares a signed snapshot of the facts. All approvals in an hourly run are committed together. A changed record requires a new approval. Previews expire after 24 hours. Repeated approvals cannot duplicate a job.
6. The workflow stages all approved updates in one in-memory batch, checks duplicates against staged and existing jobs (including archived jobs), and runs validation, unit tests, Astro type check and static build once before a single ordinary, non-force Git push. No changes means no build. On failed push/build, no Telegram update acknowledgement or success confirmation occurs; unacknowledged updates retry next eligible run. No push is allowed outside an explicitly enabled main-branch Actions run. GitHub must permit that push; if a protected branch rejects it the workflow stops safely rather than bypassing protection. With Cloudflare Pages Git integration enabled on main, a successful push triggers a rebuild. The bot confirms the Git push, not a live production deployment.
7. A daily check at 02:30 UTC (08:00 IST) closes passed deadlines and confirmed closed official postings, refreshes unchanged verified records, and reports inaccessible/changed records for human review. At most 20 due live records are checked per daily run. Inaccessible sources are not assumed closed. The site disables application links at exact deadlines. After seven IST calendar days from the last successful verification, Apply is hidden and the page displays Needs re-verification. Stale records remain eligible for daily rechecks, not falsely closed. A successful unchanged recheck restores Apply after deployment. A maximum of 20 due jobs are checked daily; large or persistently blocked catalogs may need manual review.

## One-time setup (owner)

1. Review and authorize merging `feature/individual-job-links` into main. If you have not deployed the jobs-only site yet, follow DEPLOYMENT.md to connect Cloudflare Pages to main on the free plan. Do not merge or buy anything automatically.
2. In Telegram open the official @BotFather and run `/newbot`. Set a name and username, and keep its token secret. Use a new bot only for this job intake. In BotFather you can disallow joining groups; the workflow independently rejects all group chats. Open the new bot and send `/start`.
3. Get your numeric Telegram user ID using the official API from your own computer. In PowerShell, run the following; the token is entered at a masked prompt, not included in the command history. The result prints private-chat sender IDs from current unreceived updates. Confirm the ID for your own /start message.

   ```powershell
   $secure = Read-Host "Bot token" -AsSecureString
   $botToken = [System.Net.NetworkCredential]::new("", $secure).Password
   try {
     $r = Invoke-RestMethod -Method Post -Uri ("https://api.telegram.org/bot{0}/getUpdates" -f $botToken) -ContentType "application/json" -Body '{"limit":20,"timeout":0,"allowed_updates":["message"]}'
     $r.result | Where-Object { $_.message.chat.type -eq "private" -and $_.message.text -eq "/start" } | ForEach-Object { $_.message.from.id }
   } finally { Remove-Variable botToken,secure,r -ErrorAction SilentlyContinue }
   ```

   If there is no result, send /start again. Use a new polling bot, not one with an existing webhook. Never send the token or API URL to anyone.
4. Open GitHub repository Settings → Secrets and variables → Actions → Secrets → **New repository secret**. Add:
   - `TELEGRAM_BOT_TOKEN` = token from BotFather
   - `TELEGRAM_OWNER_ID` = your numeric private Telegram sender ID
5. In the same settings, open Variables → New repository variable. Add SITE_URL matching the verified deployed HTTPS URL from Cloudflare Pages (including any path). Only when you want the automation to make approved content pushes, create `JOB_BOT_ENABLED` with value `true`. Set to `false` or delete it to pause. Repository Actions must be enabled. The workflow needs the built-in, repository-scoped GITHUB_TOKEN permission to write contents; no PAT is required.
6. Go to Actions → Job intake (owner Telegram bot) → Run workflow → branch main. Select the smoke input for a connection-only test that sends a private confirmation without publishing or acknowledging pending updates. For normal processing, leave smoke unchecked. Check that the run succeeds and you receive a reply to /start. A schedule cannot run from a feature branch. If you want to check existing posts manually, select the optional recheck input.
7. Verify that one real job passes approval, that only the intended JSON changes are committed, and that Cloudflare actually finishes deployment. **The feature is not live until all of these owner setup steps are complete.**

## First employer (required once per tenant)

The employer registry is initially empty. The bot never approves a hiring domain based on a forwarded claim. When an untrusted employer is encountered, it provides the candidate official URL (and possible ATS tenant where identifiable) for manual review. Independently open the employer's corporate careers site, confirm the employer name and that the careers page links to the same tenant, then send:

```text
/trust example-co | Example Company | https://jobs.lever.co/example-company/
```

This is a fictional format example, **not an employer to trust**. The prefix must end in a slash, be exact to the tenant, and match official applications. Greenhouse examples take the form `https://job-boards.greenhouse.io/company/jobs/`; a Workday example takes the form `https://company.wd1.myworkdayjobs.com/TenantName/job/`. Use the actual employer-specific address. Never trust a link shortener, third-party article, general hiring platform root or arbitrary redirect. For a company-owned careers domain, use the verified hiring path. The command only adds the reviewed prefix. Resubmit the lead afterward. Once trusted, future matching jobs do not require another trust command.

Commands:
- `/help`: usage
- `/jobs [search]`: private search of existing records (up to 10 results; narrow by role, company, batch, skills or location).
- `/share job-id`: returns only the matching website URL as a separate message for an active job; confirm the deployment before sharing. No listing directory is exposed by the website. The public GitHub source remains readable; this is not authentication.
- `/employers`: list trusted prefixes
- `/close job-id`: close a listing you independently confirmed is closed
- Recheck / refresh: re-fetch details; manual edits are not allowed to override verified facts.

For a new ATS not supported by the parser, or when robots.txt cannot be verified, open the job manually and share an accessible alternate official careers URL. Otherwise manually verify and use the existing content intake guide. Do not invent a deadline or treat a blocked page as proof of availability. An undisclosed deadline is allowed only when the official job-specific application is verified open. Inaccessible sources remain held privately; manually review through CONTENT_GUIDE.md, not an automatic bypass.

## Security, privacy and costs

- Only the configured owner in a private Telegram conversation can submit, trust, approve or close. Callback messages must be from the bot, signed, fresh, and reverified. No arbitrary incoming messages, raw WhatsApp messages, personal details, tokens or full page contents are committed. Pending material stays in the bot; only manually reviewed public-safe stubs may be recorded in pending-jobs.json. The existing pending lead remains unchanged until verified.
- Fetching is HTTPS-only with bounded size/time/links/redirects, public IPv4 DNS validation and DNS-pinned TLS connections, robots.txt enforcement (same-origin redirects and a single bounded retry after transient network/5xx failure, never after explicit denial), no browser cookies and no access challenge bypass. IPv6-only or dynamic pages may need manual review. Pages are untrusted data, never executed or used as instructions. Known tracking parameters are stripped and application URLs are constrained to the employer's allowed prefix. No forms are submitted.
- Actions use standard public-repository runners, pinned GitHub-maintained action versions, minimal permissions and a concurrency lock. The preflight check skips npm installation when there is no work. Approvals are idempotent; acknowledgement happens after processing. A failed build restores the data; rejected/conflicting pushes stop the poll for retry. Do not set workflow dispatch inputs or environment variables with arbitrary shell commands. Secrets are present only on the two bot steps, and withheld from child test/build processes.
- No scheduled process runs on your laptop. Keep normal free-tier budgets. The batch guard permits at most one automatic production commit per IST hour, 14 per day, 434 per calendar month, and stops at 470 known repository commits per month (conservative proxy for builds). Empty/read-only polls do not push. The 500-build Free plan is not a lifetime guarantee: manual Cloudflare rebuilds, other projects and retries may consume the account allowance independently of Git history. Keep preview builds disabled and monitor account usage. Jobs whose sources change are held for review; the daily recheck budget is 20 records, so large catalogs need a deliberate expansion plan.
- Telegram processing is polling, not instant, and it uses Telegram's cloud bot service (not end-to-end encrypted chat). Share public job messages only. Unofficial WhatsApp Web automation is not used.
- Public repository Actions logs can be seen by others; the workflow logs only operational status and sanitized failure codes. Rotate tokens in BotFather and replace the GitHub secret if exposed. If the workflow pauses for over a day, resubmit missed leads.

## Local verification

```sh
npm ci
npm run check-jobs
npm run check
npm test
npm run build
```

The intake tests simulate original links, official applications, approval, rejection, changed details, duplicate protection, blocked pages, SSRF safeguards, exact deadlines, and an actual Git push into a temporary local bare repository. No real applications or real bot messages are sent in tests. The fixture jobs never enter the deployment data.

References: [Telegram Bot API](https://core.telegram.org/bots/api), [GitHub Actions events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows), [GitHub Actions billing](https://docs.github.com/en/actions/concepts/billing-and-usage), [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html), [Lever Postings API](https://github.com/lever/postings-api), [Cloudflare Pages Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/), [Pages limits](https://developers.cloudflare.com/pages/platform/limits/).

See [automation QA](AUTOMATION_QA.md) for measured test results.
