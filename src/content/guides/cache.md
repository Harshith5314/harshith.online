---
title: System design • Cache hits and misses
kind: learn
date: '2026-12-27'
---

## First request

A browser asks for product 42. The server looks up product:42 in a fast store. On a miss it reads the database, stores a copy for 60 seconds and sends the result.

## Next request

A second shopper asks for the same product ten seconds later. A cache hit lets the server return the copy without a database read.

## When data changes

If the price changes at second 15, the old value could still appear for 45 seconds. Invalidate the copy on updates and check the authoritative price at checkout. What happens if a thousand requests arrive just as the copy expires?
