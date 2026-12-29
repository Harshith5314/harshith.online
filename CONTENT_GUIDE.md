# Content operations

## Add the next opportunity

Ask Codex “Review this public lead for publication, verify the official employer page, run validation and show evidence” followed by the link. See .agents/skills/add-job/SKILL.md. The skill is an editing aid. It requires a person or agent with access to the sources. No scraper runs on the site.

1. Open the official employer career page. Verify the final tenant, requisition, availability, disclosed deadline, timezone, qualifications and location. Record verification only after seeing the live application. Do not submit it.
2. For a new employer, add an employers.json entry keyed by employerId with the exact company and reviewed HTTPS prefix ending in a slash. Use the employer's specific ATS tenant. Never approve generic shared boards, arbitrary redirect paths or URL shorteners.
3. Add one object to src/data/jobs.json. See src/lib/schema.ts for the exact required keys and tests/fixtures/jobs.mjs for a non-publishable example. Copy the shape only. Keep unknown scalars null and lists empty. Include every key. Use a unique readable lowercase hyphenated slug and ID. Use qualifications and eligibleBatches only if explicitly confirmed. Experience levels use Fresher and Experienced. Opportunity tags can overlap, including Internship, Apprenticeship and Off-campus. Keep Full-time and Part-time in employmentType.
4. Write an original summary, responsibilities and application steps. Record postedOn and verifiedOn as YYYY-MM-DD and addedOn as an ISO timestamp with offset. Set deadline to a calendar date or exact offset timestamp when disclosed; otherwise use null (displayed as Not disclosed). Never invent an expiry date. Explicit but unparseable or conflicting dates require review. Supply an IANA deadlineTimezone or null for India. Currency and compensationPeriod accompany all disclosed money. Use numeric values in original units and preserve period, for example INR and month. Set preparationResources to [] in the jobs-only release. The existing field is reserved for a later expansion.
5. Run npm run check-jobs, npm run validate-data, npm test and npm run build. Inspect the actual job page and destination before committing. Once Git integration is configured, only an authorized production branch update publishes changes.

A date-only role closes at the next midnight in the stated zone. The browser clock drives listings. A manual closed status overrides deadlines after rebuild. Verify early closures and recheck records flagged by reviewDays. After seven IST calendar days without re-verification, the Apply button is hidden and the page shows Needs re-verification; this is not an employer closure. Successfully reverified unchanged roles regain Apply on deployment. No browser can rewrite XML already served or force search engines to revisit. Rebuild after early closures or when fresh crawler metadata is required.

Use pending-jobs.json only for minimal public-safe leads. Keep private notes in ignored private/ outside public and src. Pending means no public card, no verifiedOn value and no feed entry. The Workday lead is pending. If verified later, remove the pending record upon promotion.

## Branding and later expansion

- Update site.json for name, logo, founder, description, timezone, URL and review interval. Update socials.json only with verified owner links.
- The complete guides, resources, AI tools, resume and utilities implementation is preserved on feature/student-hub. Do not restore these routes to the jobs-only release until explicitly requested.
- GitHub issues are public. Verify issues are enabled before promotion. Never add private intake, credentials or deployment keys to Git.

## Owner-only automated intake

See AUTOMATION.md. Forward only public links to the private owner bot. The bot holds failed leads in the chat rather than writing private intake or unreviewed leads to the public repository. Approve a site/tenant only after manual confirmation. Every publishable record requires a new confirmation of the official application, a matching signed preview, all validation gates, and an explicitly enabled production workflow.
