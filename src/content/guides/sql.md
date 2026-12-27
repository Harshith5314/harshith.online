---
title: SQL interview practice
date: '2026-12-27'
---

## Keep employers with zero jobs

A LEFT JOIN preserves each employer even when there is no matching role. Count a non-null column from the joined table. COUNT(\*) counts the placeholder row as well.

## Walkthrough

```sql
WITH employers(id) AS (VALUES (1), (2)),
jobs(id, employer_id, status) AS (VALUES (9,1,'live'))
SELECT e.id, COUNT(j.id) AS openings
FROM employers e
LEFT JOIN jobs j ON j.employer_id = e.id
 AND j.status = 'live'
GROUP BY e.id ORDER BY e.id;
```

Expect (1, 1) and (2, 0). Move the status test into WHERE and employer 2 disappears. The null placeholder cannot satisfy that predicate.

## Practice

Add two closed jobs and a second live job. Predict both counts before running the query. Explain when an index on employer_id and status could help.
