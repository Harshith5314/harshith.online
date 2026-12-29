# Job intake automation — verification (28 December 2026)

The jobs-only website source and public data are unchanged. All tests used isolated synthetic records, mock Telegram/employer response functions and, for the publisher, a temporary local Git repository and bare remote. No Telegram token, chat ID, real job data or production deployment was used.

| Check | Result |
|---|---|
| Existing jobs-related unit tests | 29/29 passed |
| New intake tests | 23/23 passed |
| Combined unit/integration tests | 52/52 passed |
| Astro TypeScript check | 0 errors, warnings, hints |
| Production validation | 0 active jobs, 1 existing pending public-safe lead |
| Production build | 19 pages, 38 files, 187,274 bytes (unchanged from jobs-only release) |
| Extracted job -> real isolated Astro build | 20 pages, 39 files |
| Mobile end-to-end | Passed: legitimate fixture extraction, skill/batch/experience/location search filters, no-match state, saving, detail and exact official Apply URL |
| Mobile site visual inspection | Existing design preserved; inspected generated 360px mobile listing/detail screenshots |
| Local Git integration | Data-only commit pushed to temporary bare repository; failed validation/build restores data without pushing |
| Production fixture leakage | None; synthetic content never added to jobs.json |

New tests verify the initial public aggregator link chain, generic structured employer records, matching job-specific forms, published Lever and Greenhouse responses, owner-only bot actions, preview signing and re-verification, rejection, expiry, duplicate approvals, trusted prefixes, no unverified job publication, secure URL checks, private URL query rejection, restricted DNS address filtering, robots rules, exact deadline/unknown field behavior and daily closure/recheck behavior.

## Reproduce

```sh
npm run check-jobs
npm test
npm run check
npm run build
# Install Chromium or set CHROME_PATH first.
node tests/intake-e2e.mjs
```

Screenshot evidence is in ignored artifacts/intake/mobile-filtered-job.png and mobile-detail.png. The e2e runner makes a temporary nested build with a synthetic Testwork Labs role and deletes it afterward.

## Not yet verified

- Real network fetches on the GitHub runner, actual Telegram credentials/configuration, scheduled Actions runs, the production Git push, Cloudflare Git webhook and live deployment.
- Sources lacking structured data, explicit India location or deadline, or requiring JavaScript/login/CAPTCHA are intentionally held. There is no automatic human-equivalent browsing, no LLM, and no automatic approval of new employer tenants.
- Registry entries are manually verified once per employer through the owner command. Unknown fields are left unset; the extracted description is a factual original summary, not a verbatim description.
- The repository's existing dependency lock already contains parse5 8.1.1. It is now declared explicitly with the same pinned version; the existing installed packages were used for checks. A fresh cloud npm ci is part of the workflow but has not run in production.

Do not activate or merge the feature branch until the owner completes and authorizes setup in AUTOMATION.md.

## Hourly batching follow-up

- Local test run: 61/61 passed, including IST window boundaries, repeated manual retries, daily/monthly caps, conservative Git-history reserve, single commit for multiple approvals, real duplicate approval callbacks, failed push retaining Telegram updates, and no commits on read-only polls.
- Astro check: 0 errors, warnings or hints; data validation and production static build passed (8 pages, 19 files, zero active jobs). The 15-page existing isolated fixture output also passed independent link/no-catalog verification; no new mobile browser run was needed for the workflow-only change.
- The feature branch retains the release lock. Real Telegram polling, a real approved job, GitHub-to-Cloudflare publishing and exact live application link remain to be tested after explicit activation authorization.
- Publication guard is based on Git history, not Cloudflare's account-wide usage API. Manual dashboard builds, other projects and platform retries can consume the reserved capacity; no third-party plan is guaranteed free forever.

## Extraction upgrade (28 December 2026)

- 71/71 unit and integration tests passed; eight focused extraction/robots tests passed again after tightening the conflicting-country guard.
- Astro check: zero errors, warnings and hints. Job validation passed; no production job data changed.
- Static build: eight informational/error routes, 19 files, 62,418 bytes; no public directory or job listing payload added. Vite reported an existing dependency-level unused-import warning.
- Added microdata, explicit HTML facts, richer apply-link discovery, same-job application verification, and bounded robots retry/redirect handling. Tests cover duplicate protection, contradictory records, hidden forms, untrusted tenants, and blocked sources.
- Test sources are synthetic fixtures, not a live Zycus/SenseHQ response. A blocked or unverified robots policy is still a hard stop. JavaScript-only rendering is intentionally unsupported; no untrusted remote scripts run inside the credential-bearing runner.
- No new packages, paid APIs, workflow schedule changes or production release. Separate owner authorization remains required for main.

## Custom schedule (28 December 2026)

- 73/73 automated tests passed, including exact UTC-to-IST cron mapping, all selected/off-hours, midnight rollover and unchanged daily/monthly quotas.
- Astro check, job validation and static build passed (19 files, 62,418 bytes). Website content and Telegram configuration unchanged.
- Production activation requires owner approval; live scheduled execution has not yet been verified.

## Undisclosed deadlines and stale review (29 December 2026)

- 77/77 automated tests passed; Astro check returned zero errors, warnings or hints. Job validation and the production static build passed (19 files, 62,871 bytes, no production job records changed).
- The GitHub feature-branch browser run 52441465418 on Ubuntu 24.04 passed all 15 detail routes, mobile layout, WCAG axe checks, exact expiry, stale Apply hiding, individual share URLs, and absence of the public directory and cross-job data. The local Chromium binary was missing and its download blocked; the first cloud attempt on ubuntu-latest was incompatible with the pinned Playwright release. The supported runner passed. Screenshots were generated in CI but not manually inspected.
- Missing deadlines no longer block verified open applications. Invalid/conflicting disclosed dates, ambiguous job identities, robots restrictions, and blocked pages remain holds. The seven-IST-calendar-day verification cutoff is conservative and applies to known and unknown deadlines; stale openings are not closed automatically.
- A clean npm install reported 43 pre-existing advisory findings (23 moderate, 19 high, 1 critical). No dependency versions changed; audit/remediation is a separate task. No paid API, runtime backend, public directory or schedule change.
- The temporary QA workflow was removed after testing. Actual third-party links (including Zycus and Amazon) have not been verified by this version on the live Telegram runner. Production release requires separate authorization.

## Security and live intake review (29 December 2026)

- Dependency audit: 43 reported findings (1 critical, 19 high, 23 moderate) reduced to 0 using current patched Astro, Zod, Tailwind, language-server/checker and Lighthouse versions, scoped selector/parser dependency overrides, and removal of the five unused old-hub packages and unused QR types. This is a point-in-time npm audit, not a guarantee of absence of security flaws; revisit overrides when upstream SVGO adopts patched versions.
- 84/84 automated tests passed, including bounded binary/body decompression, malformed encoding rejection, and a single retry for transient, unacknowledged Telegram preflight reads. Configuration/authentication, competing polling and rate-limit errors are surfaced without logging token, URL or response.
- The existing scheduled Telegram preflight on 29 December failed after roughly 20 seconds before intake. The new retry is tested; recovery using the production Telegram credentials has not yet been verified. Schedule and publication quotas unchanged.
- Read-only runner tests (52443225084 and 52443624259): a public intermediary led to the official Amazon domain. The compressed response failure was fixed by bounded gzip/deflate/Brotli decoding. A Zycus source still failed robots verification. All holds produced zero publications. The real employer registry and job data were never modified. A final in-memory Amazon-only diagnosis (52444009617) found no unambiguous job posting in the static response; no job-specific application form was therefore verified. A manual review or alternate official job/application URL is still needed. No raw leads are committed and no restriction is bypassed.
- The initial browser run exposed the changed Astro CLI entry point; fixture runners now resolve the installed package's declared CLI. Run 52443624259 passed the clean install, zero-advisory audit, unit/type/data checks, static build (19 files, 62,624 bytes), all 15 isolated details, exact expiry, stale Apply hiding, mobile/desktop layout and WCAG axe checks. All three screenshot artifacts were manually inspected: no clipping or overlap observed; stale mobile listing shows "Needs re-verification" without Apply.
- Temporary QA workflow removed. Production release still needs separate authorization. No new service, paid API, account permission, public directory or schedule.

## On-demand testing, verified share messages and optional webhook (29 December 2026)

- Local 89/89 unit tests passed; new tests cover manual override without bypassing hour/day/month caps, exact rendered fingerprint, deployment timeout, share-ready message, webhook secret and owner enforcement, SQLite-backed queue deduplication and ack-after-flush.
- Local data, type and static build checks passed; all 15 isolated fixture routes have the exact fingerprint and no directory, feed, cross-job payload or shared-bundle job data. Local Chromium binary was missing; the browser check was moved to the isolated GitHub Actions runner, not skipped.
- GitHub Actions run 52455705349 completed successfully: clean install, unit/data/type checks, static build, official Playwright Chromium install, mobile/desktop browser checks, accessibility, expiry controls, all individual outputs. No real job, employer, token, or private message used. No production changes.
- Manual Process now is implemented. The optional webhook Worker and D1 inbox are tested against a local SQLite adapter; actual Cloudflare Worker/D1 deployment and Telegram webhook cutover have not been done. Optional GitHub fine-grained test dispatch requires separate permission. No subscription upgrade is planned, but free-tier quotas and third-party availability still apply.
- The production bot must be tested after authorized deployment. The temporary branch QA workflow is removed from the release tree. Original 14 schedules and build budgets retained. Existing polling remains the fallback when no inbox is configured.
