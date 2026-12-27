# Release QA — 27 December 2026

**Status: 35/35 local release gates passed, feature branch synchronized. Production deployment remains unauthorized and live-host/handset checks are outstanding.** No merge, DNS purchase or deployment. Production has no verified live vacancies: an unverified lead is held in pending intake. Synthetic examples are isolated in tests and the fixture preview.

## Reproduction

Node 24, npm, Astro 5.16.6, Playwright 1.55.1, Chromium 131.0.6778.0, Lighthouse 12.8.2. Test commands are in README. Results below concern the tested static build, not a live host. Screenshots and raw reports are kept in ignored artifacts/ (not dist).

| # | Gate / command | Status | Expected → observed / evidence |
|---|---|---|---|
| 1 | `npm ci --offline` (separate clean checkout) | PASS | Lockfile installation → 639 packages installed; build and checks completed. npm reports dependency deprecation and install-script notices. |
| 2 | `npm run build` | PASS | Static output within budgets → 57 Astro pages, 89 files, 3,509,302 bytes. |
| 3 | `npm run check` | PASS | No diagnostics → 31 checked files, 0 errors/warnings/hints; final strict `tsc --noEmit` passed after the regex worker fix. |
| 4 | `npm test` | PASS | Reject invalid input → invalid dates/ranges/live fields rejected. |
| 5 | `npm test` | PASS | Duplicate ID, slug, requisition and tracking-equivalent apply URL rejected. |
| 6 | `npm test` | PASS | HTTP, deceptive host, wrong tenant and credentials rejected. |
| 7 | `npm test`; fixture browser | PASS | Case-insensitive search across role, team, requisition, batch, experience, opportunity, employment, mode, location, qualification, skills and company. |
| 8 | `npm test`; fixture browser | PASS | Combined filters, unknown batches, incompatible salary units and descending comparable salary ordering pass. |
| 9 | Fixture browser, extended browser, unit | PASS | Direct URL, history, reset, search updates, fresher/internship/remote/experienced presets verified. |
| 10 | Fixture browser | PASS | Visible count 12 then 15; grid mode persisted across navigation and list mode persisted after reload. |
| 11 | `npm test`; fixture and extended browser | PASS | IST and New York DST immediately before/at/after; fixture exact expiry verified in America/New_York browser timezone. |
| 12 | Unit/fixture browser | PASS | Manual closure excluded; focus/pageshow updates; expired archive and saved closed entry checked. |
| 13 | Fixture browser | PASS | No active href on detail or saved expired job after exact cutoff, including sticky controls. |
| 14 | Fixture and extended browser | PASS | Bookmark persists across navigation; denied localStorage produces page-only state and visible notice. |
| 15 | Root browser | PASS | Save resource/tool, export, valid import, malformed import rejection. |
| 16 | Root browser, validation/build | PASS | Search, zero-live-job empty state, production/fixture separation. |
| 17 | Root and extended browser | PASS | Dark/light/system cycle and reload, changing system scheme retain system setting. |
| 18 | Root/fixture browser | PASS | Mobile drawer, bottom navigation, sticky CTA rendered and no sticky overlap reported. |
| 19 | Root/fixture browser | PASS | No horizontal overflow at 320/360/390/430/768/1024/1440/1920 CSS px (also 1366). |
| 20 | Root/fixture and extended browser | PASS | Heading/control width and sticky overlap pass; expanded filter bounds and a very long synthetic title verified. Visually inspected 16 desktop/mobile screenshots. |
| 21 | Root browser; release accessibility | PASS (local) | CSS zoom 200% on home and 34 dark/light template checks at 640 CSS px/DPR 2 (1280 physical px at 200% zoom). No horizontal overflow or clipped headings/controls; 16 enlarged screenshots inspected. |
| 22 | `python tests/output.py`; nested output; browser | PASS | Root 58 HTML pages/3,575 references; nested 73 pages/5,435 references; missing URL returns 404. External application URL configuration validated; external availability not guaranteed. |
| 23 | Root/fixture browser | PASS | No page errors, unexpected console failures or external HTTP requests during tested flows; empty failure arrays. |
| 24 | Root and extended browser | PASS | Keyboard search, Escape, 35 sequential Tab presses remain within modal focus cycle, drawer focus restored. |
| 25 | Root browser / axe; release accessibility | PASS (local) | 34 WCAG 2.0/2.1 A/AA scans cover 17 representative root/fixture views in light/dark; initial link-only color distinction defect fixed with underline; repeat zero violations. Primary ink, secondary ink and accent against the three surfaces tested 5.35:1–18.28:1 across themes. Labels and icon controls manually inspected in screenshots and markup. |
| 26 | `npm run build`; output checker | PASS | RSS, XML sitemap and robots generated, parseable and root/nested links checked. |
| 27 | Output checker, schema tests | PASS | Canonical paths consistent; no production fake JobPosting; fixture eligible and expired structured data checked by build/validation. |
| 28 | Root/fixture, extended and release accessibility | PASS (local) | Chromium CDP installability diagnostics for root and nested return zero errors; service worker ready/controller, offline fallback, reconnect, manifest, old cache cleanup and unrelated cache preservation verified. Physical handset installation remains a live deployment check. |
| 29 | Root browser | PASS | Draft save, reset/restore/delete, A4 print PDF, local PDF text extraction and pasted text analyzer tested using synthetic document. |
| 30 | Root browser, `npm test` | PASS | Every utility example output, clear, empty-input error and core conversions passed. Regex initialization timeout separated from 1 s execution timer after slow-device startup regression; normal match, excessive expression timeout and retry passed. |
| 31 | Root and extended browser | PASS | No unexpected network requests with synthetic resume; draft storage isolated from bookmarks, deletion and denied storage tested. |
| 32 | Root build/preview, headers | PASS (local) | Cloudflare configuration and CSP through local test server verified. Live host checks BLOCKED (not authorized). |
| 33 | `node tests/fixture-build.mjs`; fixture browser | PASS (local) | Nested 72 Astro pages/104 files/5,749,592 bytes; jobs/detail/404/assets and service worker scope verified locally. Live GitHub Pages checks BLOCKED (not authorized). |
| 34 | Dependency and static output inspection | PASS | No required paid services, runtime AI, database or server dependency. |
| 35 | `npm run audit:mobile` (three runs per page) | PASS (local medians) | Final medians: 99/99/100/99 performance, accessibility/best-practices/SEO 100 on each; all median LCP below 2.5 s and CLS 0. Individual outliers retained. |

38/38 unit tests passed, 24/24 root browser cases, 3/3 nested browser cases and 5/5 supplemental browser cases passed (32 total). Release accessibility: 34/34 theme/viewport scans; no-JavaScript read-only boards and details; 2/2 Chromium installability diagnostics (37 cases total). Browser failure JSON arrays empty. Run supplementary checks with `CHROME_PATH=/path/to/chromium node tests/extended.mjs` and `node tests/release-accessibility.mjs` after root and fixture builds. Initial expanded scan exposed a genuine link styling issue; the no-JavaScript check needed whitespace-normalization of its assertion. Both were corrected and affected tests rerun.

## Lighthouse mobile — final 12-run audit

Lighthouse 12.8.2, Chromium 131.0.6778.0, navigation mode, simulated mobile throttling: 150 ms RTT, 1,638.4 kbps throughput, 4x CPU slowdown, 412x823 CSS px, DPR 1.75. Three independent runs per route, on the static root production build. Raw JSON: artifacts/release-final/{home,jobs,resources-prep,tools-json}-{1,2,3}.json; summary.json.

| Page | Performance | Accessibility | Best practices | SEO | LCP ms | CLS | All 3 performance runs |
|---|---:|---:|---:|---:|---:|---:|---|
| Home | 99 | 100 | 100 | 100 | 1646 | 0 | 38, 99, 99 |
| Jobs | 99 | 100 | 100 | 100 | 1570 | 0 | 100, 99, 66 |
| Resource /prep/ | 100 | 100 | 100 | 100 | 1440 | 0 | 97, 100, 100 |
| JSON utility | 99 | 100 | 100 | 100 | 1603 | 0 | 64, 99, 99 |

All four pages meet the requested **median** targets. The home (38), jobs (66) and JSON (64) outliers are real and retained. Their measured LCP values were 5,070, 2,639 and 2,823 ms respectively. Lighthouse environment benchmark indices varied substantially (12.5–1231.5); the outlier runs had indices 193, 183 and 12.5. This documents host variability rather than claiming consistently perfect performance or guaranteeing live performance.

Changes after the baseline: publish initial job counts/empty state and verified-build snapshot listings in HTML with runtime Apply links still disabled until checked; avoid unnecessary card reordering/text mutations; distinguish prose links via underline; separate regex worker startup from execution. The jobs median CLS decreased from 0.0325 to 0. The final performance figures are measured, not estimated.

## Lighthouse mobile — baseline before final optimizations

Default Lighthouse simulated mobile throttling, navigation mode. Browser version above; three runs per page. Raw JSON: artifacts/release/{home,jobs,resources-prep,tools-json}-{1,2,3}.json; artifacts/release/summary.json. Medians:

| Page | Performance | Accessibility | Best practices | SEO | LCP ms | CLS |
|---|---:|---:|---:|---:|---:|---:|
| Home | 98 | 100 | 100 | 100 | 1731 | 0 |
| Jobs | 90 | 100 | 100 | 100 | 1512 | 0.0325 |
| Resource /prep/ | 99 | 100 | 100 | 100 | 1456 | 0 |
| JSON utility | 90 | 100 | 100 | 100 | 1587 | 0 |

Performance varied substantially between runs. Local-only dependency bundles, reduced layout shifts, deferred interactivity and lighter static output were tested. Measured TBT for representative failed runs was 400 ms (jobs) and 375 ms (JSON); the jobs trace attributed many long tasks to unattributable browser work, while JSON showed style/layout and startup script activity. Rerun on an idle machine and diagnose these tasks; do not substitute estimates. Simulated throttling: 150 ms RTT, 1,638.4 kbps throughput, 4x CPU slowdown, 412x823 CSS px, DPR 1.75.

## Screenshot evidence

artifacts/screens/{home,empty,resources,saved,resume,tools,fixture-board,fixture-detail}-{1366,360}.png. Fixture examples use synthetic data and must never be published. See also artifacts/release-accessibility/{dark,light}-*-200.png and results.json for enlarged viewport evidence. The live release must still be verified on a real handset.

## Next unfinished steps

- All 35 local release gates executed and passed according to the required medians and local scope. The owner must separately authorize production publication before live-host checks.
- Repository-scoped GitHub access was restored on 27 December 2026. Full 83-file source checkpoint uploaded to feature/student-hub at ff02906a28e9ae55f3ec73b93d7d7b8c45435730; fixes uploaded to 35accdb6e15e993fad9e8a7176a3958785417100. The expanded browser QA checkpoint was uploaded at 4a5583ab1456afb7aa0dcedb1d0d562c53428070. All three remote trees matched their local source trees exactly. Verified main unchanged. Never merge or deploy without authorization.
- Verify candidate vacancies directly on authorized employer sites before changing pending entries to published jobs.
- Supply assigned host URL, set SITE_URL, deploy only with owner authorization, and verify real host headers, canonical URLs, install/offline and external application destinations.
