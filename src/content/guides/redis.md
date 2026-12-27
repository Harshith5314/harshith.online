---
title: Redis fundamentals
date: '2026-12-27'
---

## Give cached data a lifetime

A product page reads an item repeatedly. Use an item ID as the key. On a miss load from the database, return the data and set a short lifetime. A hit avoids the database round trip.

## Walkthrough

```text
SET product:42 "blue mug" EX 60
GET product:42
TTL product:42
DEL product:42
GET product:42
```

Run these commands in a disposable Redis database. GET initially returns blue mug. TTL reports the remaining seconds. After DEL the lookup misses even if time remains.

## Practice

A cache can evict an entry early. Keep a source of truth, invalidate on edits and test the miss path. If many requests miss together, group concurrent loads for the same key.
