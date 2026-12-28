# Individual job links

The public homepage is informational. Only individual job detail pages are emitted. Category, browse-all, saved, related, RSS, sitemap, public catalog payload, and public submission routes are removed. Published detail pages have noindex/nofollow/noarchive metadata and Cloudflare response headers. The old offline worker is retired. The owner searches existing records via private Telegram /jobs and retrieves only one website URL via /share job-id; set SITE_URL to the same HTTPS deployment origin as the site build. Always verify live availability before forwarding.

This is unlisted access, not authentication. A shared link can be forwarded or guessed. Crawlers may ignore indexing directives. The public GitHub repository retains published job data and previous branch history. Actual access control would require a separate authenticated architecture and a non-public data store.

Duplicate prevention remains in place. The previously discussed 2-hour batch publishing and free-tier hard stop are separate pending changes; the existing bot can still commit a job immediately. The bot is disabled and production is unchanged. Do not merge or activate until the owner authorizes deployment and the remaining cost safeguards are addressed.

## Verification

- 53/53 automated tests passed, including owner-only search and exact single-link sharing.
- Astro check: 0 errors, warnings or hints.
- Production build: 8 pages / 19 files / 62,418 bytes, no active or synthetic jobs.
- Isolated 15-job build: 23 pages / 34 files / 172,996 bytes. All local links and assets verified by tests/output.py. tests/individual-output.mjs passed all 15 isolated pages, exact sharing URLs, no public directory/feed and no other-job data in shared bundles.
- Browser-based tests were attempted, but the installed Chromium wrapper points to a missing executable. Visual, browser interaction and accessibility tests for this version remain unverified. Re-run npm run test:e2e and node tests/intake-e2e.mjs with a working Chromium before deploying.
