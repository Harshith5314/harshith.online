# Harshith.online

An Astro static career and learning hub for Indian students and developers. Built with TypeScript, Tailwind and local browser tools. The name does not imply control of a DNS domain.

## Start

Use Node 24 and npm. From this repository root run

```sh
npm ci
npm run dev
```

Open the local URL Astro prints. For a production preview run

```sh
npm run check-jobs
npm run validate-data
npm run check
npm test
npm run build
npm run preview
```

Use HTTP on localhost or HTTPS. Do not open HTML files by double-clicking. Production output is in `dist/`. The preview command does not emulate Cloudflare response headers. The browser test server does.

## Check a release

Install browser binaries once using `npx playwright install chromium` or set CHROME_PATH to a compatible local Chromium executable. Run the following after building.

```sh
npm run test:e2e
node tests/fixture-build.mjs
npm run test:e2e -- --fixture
node tests/extended.mjs
node tests/release-accessibility.mjs
python tests/output.py
npm run audit:mobile
```

Browser artifacts are written to ignored `artifacts/`. The release accessibility run checks WCAG 2.0/2.1 AA at a 640 CSS-pixel layout viewport with DPR 2 (equivalent to a 1280-pixel desktop at 200% zoom), as well as Chromium installability in both root and nested builds. The fixture build copies source into an isolated temporary directory, uses synthetic job data and a nested URL, and leaves dist untouched. Never deploy the fixture directory. The Lighthouse runner uses Chrome debugging port 9322 locally. Run it on an idle machine. Move previous artifacts/audit aside before measuring a new release.

## Map

- src/data holds reviewed records and identity settings
- src/content holds guides and news
- src/components, layouts and pages implement accessible views
- src/lib holds URL, date, storage, schema, filtering and conversion logic
- src/scripts handles interactive browser features
- public holds static icons, art, headers, theme initialization and service worker
- scripts validates records and generates distribution metadata
- tests contains unit tests, browser tests, Lighthouse and isolated examples
- .agents/skills/add-job and AGENTS.md guide reviewed intake
- .github/ISSUE_TEMPLATE contains public forms

See [content editing](CONTENT_GUIDE.md), [deployment](DEPLOYMENT.md), [contributing](CONTRIBUTING.md) and [QA evidence](QA_REPORT.md).
