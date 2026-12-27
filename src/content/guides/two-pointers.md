---
title: Two pointers in Python
kind: learn
date: '2026-12-27'
---

## The pattern

Find two numbers that add to 9 in the sorted list [1, 3, 6, 10]. Start at opposite ends. The first sum is 11. Even the smallest number paired with 10 is too large, so discard 10. Now 1 + 6 is too small. Move left forward to find 3 + 6.

## Implementation

```python
def pair(a, target):
    left, right = 0, len(a) - 1
    while left < right:
        total = a[left] + a[right]
        if total == target:
            return left, right
        if total < target:
            left += 1
        else:
            right -= 1
    return None
```

## Practice

Each step discards one position. Time is O(n) and extra space is O(1) for sorted input. Try [4, 4] and [4] with target 8. Why must the loop use a strict inequality?
