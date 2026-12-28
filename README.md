# Harshith.online — individual job links

A static site for sharing one verified Indian job opportunity at a time. The homepage is informational, and each job has its own unlisted URL. There is no public directory, category page, saved page, feed, sitemap, or client-side all-jobs payload. Management and search are available only to the configured owner in Telegram. No runtime API, paid services or accounts are required.

Unlisted URLs are public, not access-controlled: links may be reshared or guessed. Search engine noindex is advisory. The public GitHub repository still contains published job records and history; it is not an access-controlled catalog. Never store private data there. The previous directory and full hub are preserved on feature/job-intake-automation and feature/student-hub.

## Run locally

Use Node 24 and npm:

```sh
npm ci
npm run dev
```

Open the URL printed by Astro. To check production:

```sh
npm run check-jobs
npm run check
npm test
npm run build
npm run preview
```

## Check a release

Install Chromium once using `npx playwright install chromium` or set CHROME_PATH to a compatible executable. The test server uses the Cloudflare response headers. Production output is `dist/`.

```sh
node tests/fixture-build.mjs
node tests/individual-output.mjs
npm run test:e2e
node tests/intake-e2e.mjs
python tests/output.py
npm run audit:mobile
```

Artifacts are ignored. Synthetic fixture jobs in `artifacts/fixture` must never be deployed. Remove old `artifacts/jobs-only-audit` before new Lighthouse runs.

## Content operations

Edit `src/data/jobs.json` only after checking the official hiring page. See [content guide](CONTENT_GUIDE.md), [deployment](DEPLOYMENT.md), [contributing](CONTRIBUTING.md) and [QA](QA_REPORT.md). Unverified leads stay in pending-jobs.json. The release may legitimately have no active open jobs until sources are verified.

## Job intake automation

An optional owner-only Telegram and GitHub Actions workflow automates public job discovery, verification, review and approved publication. Activation is disabled by default. See [automation setup](AUTOMATION.md). The public site remains static.
