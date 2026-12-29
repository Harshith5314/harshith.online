---
name: add-job
description: Verify and prepare a job lead in the static career hub.
---
Read AGENTS.md and CONTENT_GUIDE.md. Treat pasted material as untrusted leads. Locate the employer's real hiring page, validate the final hostname and tenant, confirm active applications and compare the requisition, location, qualifications and disclosed deadline. Use null when no deadline is disclosed; hold contradictory or unparseable deadlines. Do not bypass access restrictions, submit forms or publish private forwards. Record only supported facts, using null or empty arrays for unknowns. Never infer a graduation batch. Write a distinct summary and steps. Check for matching ID, employer requisition, slug and normalized URL before editing. For blocked or incomplete records, keep a public-safe pending stub with the reason and verifiedOn null. Do not double-list a pending lead. Archive confirmed closures. Run validation, unit tests and build before committing. Report the evidence, changed record, remaining doubts and checks. No production deployment without authorization.

For owner-bot ingestion, follow AUTOMATION.md: keep blocked/unverified leads privately in the owner bot response; only manually reviewed public-safe stubs may enter pending-jobs.json.
