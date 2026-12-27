---
title: Git internals
date: '2026-12-27'
---

## A commit stores a snapshot

Git names file contents with a blob ID. A tree pairs names and modes with blobs or other trees. A commit points to a root tree and records parents, author and message. Two commits can reuse an unchanged blob.

## Walkthrough

```sh
git init demo && cd demo
echo first > idea.txt
git add idea.txt
echo second >> idea.txt
git show :idea.txt
git diff
```

Run in a new scratch directory. The index still shows first, while the working file also contains second. A commit now would capture only first. Stage again and inspect the difference with git diff --cached.

## Practice

A branch is a movable name for a commit. Explain why switching branches can change the working file without deleting the previous commit.
