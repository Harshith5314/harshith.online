# Content operations

## Add the next opportunity

Ask Codex “Review this public lead for publication, verify the official employer page, run validation and show evidence” followed by the link. See .agents/skills/add-job/SKILL.md. The skill is an editing aid. It requires a person or agent with access to the sources. No scraper runs on the site.

1. Open the official employer career page. Verify the final tenant, requisition, availability, deadline, timezone, qualifications and location. Record verification only after seeing the live application. Do not submit it.
2. For a new employer, add an employers.json entry keyed by employerId with the exact company and reviewed HTTPS prefix ending in a slash. Use the employer's specific ATS tenant. Never approve generic shared boards, arbitrary redirect paths or URL shorteners.
3. Add one object to src/data/jobs.json. See src/lib/schema.ts for the exact required keys and tests/fixtures/jobs.mjs for a non-publishable example. Copy the shape only. Keep unknown scalars null and lists empty. Include every key. Use a unique readable lowercase hyphenated slug and ID. Use qualifications and eligibleBatches only if explicitly confirmed. Experience levels use Fresher and Experienced. Opportunity tags can overlap, including Internship, Apprenticeship and Off-campus. Keep Full-time and Part-time in employmentType.
4. Write an original summary, responsibilities and application steps. Record postedOn and verifiedOn as YYYY-MM-DD and addedOn as an ISO timestamp with offset. Set deadline to a calendar date or exact offset timestamp. Supply an IANA deadlineTimezone or null for India. Currency and compensationPeriod accompany all disclosed money. Use numeric values in original units and preserve period, for example INR and month. List valid resource IDs for preparationResources.
5. Run npm run check-jobs, npm run validate-data, npm test and npm run build. Inspect the actual job page and destination before committing. Once Git integration is configured, only an authorized production branch update publishes changes.

A date-only role closes at the next midnight in the stated zone. The browser clock drives listings. A manual closed status overrides deadlines after rebuild. Verify early closures and recheck records flagged by reviewDays. No browser can rewrite XML already served or force search engines to revisit. Rebuild after early closures or when fresh crawler metadata is required.

Use pending-jobs.json only for minimal public-safe leads. Keep private notes in ignored private/ outside public and src. Pending means no public card, no verifiedOn value and no feed entry. The Workday lead is pending. If verified later, remove the pending record upon promotion.

## Guides, links and tools

- Resources live in resources.json. Copy an existing shape, add tags, level, date, format and a verified URL. For local assets put small PDFs in public/files and use files/filename.pdf. A local WebP thumbnail uses images/filename.webp. Provide a full HTTPS post URL if available. Only share material you have permission to distribute.
- MUSE and OPENBOT require the actual guide links and format confirmation. Keep their URLs null until supplied. ScaleDM paths are /resources/muse/ and /resources/openbot/.
- For tools.json check the official pricing page. Enter checked date, limitations, tier, features, categories and alternative IDs. License is a separate optional field. Do not assume open-source hosting is free.
- Add src/content/guides/slug.md or src/content/news/slug.md with the existing front matter shape. Use a single-line plain title, date in quotes and optional level. Use second-level headings. Write original examples. Link sources in news and state why the change matters. Publish current news manually. The included item is a historic launch recap.
- Update site.json for name, logo parts, founder, description, timezone, site URL and review interval. Update socials.json for Instagram, GitHub, invitations and posts (objects with title and url). Contact currently uses Instagram. GitHub issues are public. Verify issues are enabled before promotion. Do not add secrets.
- Leave WhatsApp, Telegram, contact email and post entries empty until the owner provides them. No paid analytics, credentials or deployment keys belong in this repo.
