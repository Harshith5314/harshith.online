# Jobs-only release quality report — 28 December 2026

Scope: `feature/jobs-only`, derived from the verified full hub on `feature/student-hub`. The original branch and production `main` are unchanged. The new site exposes only jobs and related support/legal pages. The root and `/jobs/` alias share a canonical root URL. Non-job routes and their bundled scripts are absent. The old dependency lock was retained to preserve reproducible installation, but unused utilities are no longer imported or compiled.

## Checks

- Static build: 19 generated pages, 38 files / 187,274 bytes in production (excluding unverified leads and synthetic fixtures).
- Type check: 0 errors, 0 warnings, 0 hints.
- Data validation: 0 active/expired entries, 1 pending lead (S&P Global). No fabricated job listings.
- Unit tests: 29/29 (search, filters, eligibility, salary units, deadlines, validation, deduplication, storage and reserved route).
- Root (20 HTML files, 473 references) and nested fixture (35 HTML files, 1,118 references) local link/asset/anchor integrity passed; resources, tools, learn, news and post feed absent.
- 15/15 browser regression cases passed (7 root, 3 nested, 5 extended). Tests cover root and nested paths, responsive widths from 320 to 1920, categories, search, filter history, bookmarking, expiry boundary, denied storage, 404, theme, PWA, offline and service worker upgrades.
- 20/20 dark/light WCAG 2.0/2.1 AA scans at the 200% zoom-equivalent viewport passed with no axe violations. Readable static job details with no JS and both Chromium installability diagnostics passed.
- Desktop/mobile screenshots inspected with synthetic records in an isolated fixture and the actual empty production job board. A light-theme contrast issue on the submit button was identified, corrected and passed on rerun. Mobile More menu was tightened for narrow viewports.
- Six local Lighthouse mobile runs (Chromium 131, three per page): homepage median performance 97 (97/87/100), accessibility 100, best practices 100, SEO 100, median LCP 1,287 ms, CLS 0.00954. Saved median performance 95 (100/95/75), accessibility 100, best practices 100, SEO 66 (intentional noindex; is-crawlable was the only failed SEO audit), median LCP 1,448 ms, CLS 0.00351. Performance scores varied; these are local measurements rather than guarantees of live speed.
- Real deployment, production Lighthouse and physical-phone install are not yet verified.

## Release limitations

The production jobs list is empty until official applications are confirmed. The Workday challenge prevented confirmation of the pending lead's status/deadline. Do not promote it without independent evidence. The previous full hub's 35-gate report remains on its original branch; those scores must not be claimed as this release's scores.

The jobs-only feature branch must not merge into main or deploy without separate owner authorization.
