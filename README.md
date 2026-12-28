# Harshith.online — jobs-only release

A focused, static job board for Indian candidates: verified jobs, internships, filters, deadline status, details, saved jobs and direct employer applications. No accounts, database, runtime APIs, tracking or paid services.

The complete previous career hub (resources, guides, news, resume and browser tools) is preserved on `feature/student-hub`. This branch intentionally excludes those routes and their assets from the build. The homepage is the job board; `/jobs/` remains a compatible alias.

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
npm run test:e2e
node tests/fixture-build.mjs
npm run test:e2e -- --fixture
node tests/extended.mjs
node tests/release-accessibility.mjs
python tests/output.py
npm run audit:mobile
```

Artifacts are ignored. Synthetic fixture jobs in `artifacts/fixture` must never be deployed. Remove old `artifacts/jobs-only-audit` before new Lighthouse runs.

## Content operations

Edit `src/data/jobs.json` only after checking the official hiring page. See [content guide](CONTENT_GUIDE.md), [deployment](DEPLOYMENT.md), [contributing](CONTRIBUTING.md) and [QA](QA_REPORT.md). Unverified leads stay in pending-jobs.json. The release may legitimately have no active open jobs until sources are verified.

## Job intake automation

An optional owner-only Telegram and GitHub Actions workflow automates public job discovery, verification, review and approved publication. Activation is disabled by default. See [automation setup](AUTOMATION.md). The public site remains static.
