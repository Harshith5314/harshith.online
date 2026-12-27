---
title: Reading an API response
date: '2026-12-27'
---

## Separate transport from business data

An HTTP response includes a status, headers and sometimes a body. A 200 response can still have an empty results array. A 204 response has no body to parse.

## Walkthrough

```js
async function names(response) {
  if (!response.ok) throw Error(String(response.status))
  if (response.status === 204) return []
  const data = await response.json()
  if (!Array.isArray(data.items)) throw Error('Missing items')
  return data.items.map((x) => x.name)
}
```

Test with a 200 response containing {"items":[{"name":"Asha"}]}. Expect a one-element array. Replace items with an object and confirm the shape check fails.

## Practice

Compare 401, 404 and 429. Which one might a client retry after waiting? Check Retry-After when supplied and limit automatic retries to safe requests.
