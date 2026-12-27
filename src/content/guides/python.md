---
title: Python fundamentals
date: '2026-12-27'
---

## Group records with a dictionary

Count the cities in a list of job records. A dictionary maps each normalized city to an integer. Start missing keys at zero and increment once per row.

## Walkthrough

```python
def counts(cities):
    result = {}
    for raw in cities:
        city = raw.strip().casefold()
        if city:
            result[city] = result.get(city, 0) + 1
    return result

assert counts([" Pune ", "PUNE", ""]) == {"pune": 2}
```

The first row creates a key, the second reuses it and the blank row contributes nothing. Try an empty list. The output should be an empty dictionary.

## Practice

Change the function to group original job titles by city. Use a separate list for each key. Explain why sharing one mutable list across cities breaks the grouping.
