# Deployment runbook

## Cloudflare Pages

Official limits checked 27 December 2026. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) include 500 builds per month on Free, up to 20,000 files and 25 MiB per asset. The project sets tighter budgets. Free plans may change. No custom domain, paid service or runtime function is required.

1. Enable two-factor authentication on GitHub and Cloudflare. Review feature/jobs-only (the complete original hub is preserved on feature/student-hub). Merge only after the owner authorizes publication.
2. In Workers & Pages create a Pages project with Git integration. Grant access only to the target repository. Use project suggestion harshith-online if available. Select main as production, repository root, Node 24 via NODE_VERSION, npm run build and output dist.
3. Set SITE_URL to the assigned HTTPS address including any deployment path. The default is local. If the final address was unknown at the first build, rebuild with the assigned address before indexing or sharing. Do not use the repository name as a presumed DNS address.
4. Confirm home, /jobs/, /jobs/freshers/, /saved/, /404.html and a missing URL, /rss.xml, /manifest.webmanifest, /sw.js, canonical links and CSP. Confirm the retired tools/resources/learn/news paths return 404. Verify the employer destination for live jobs. Test install and offline navigation on a physical phone. Confirm submissions open the proper GitHub forms.
5. Changes on the production branch trigger builds. Budget builds including preview deployments. For a bad release, use an earlier successful production deployment's rollback menu and revert the faulty source change before the next production build. See [rollback guidance](https://developers.cloudflare.com/pages/configuration/rollbacks/).

## Backup

[GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) include 1 GB published size and a soft 100 GB monthly bandwidth limit. GitHub Free supports public repositories subject to its usage rules.

Use SITE_URL=https://harshith5314.github.io/harshith.online/ for a project site if that is the assigned URL. Build from the same source with npm ci and npm run build. Publish only dist including .nojekyll to a dedicated gh-pages branch and select that branch's root in Settings → Pages. Do not publish src, tests or artifacts. GitHub Pages ignores Cloudflare _headers and _redirects. Header controls and edge redirects are unavailable there. Verify the nested manifest, 404 assets and service worker scope. Personal browser storage is origin-specific, so use bookmark export/import when moving.

## Rename

Update site.json and socials.json. Assign SITE_URL to a new Pages project or optionally attach an owned domain using Custom domains and follow the DNS steps. Registration and renewals may cost money. Verify metadata, deep links, feeds and offline behavior. Keep the old project on an independent redirect branch for six months or longer. Replace NEW-HOST in the commented _redirects rule on the old site only, remove conflicting static files and check nested paths for a single 301 without loops. Update the Instagram bio; only publish links to routes that exist in the current release.
