---
id: T-008
title: Health diagnostics (hangar doctor) and shadow backup (hangar sync)
status: not_started
priority: low
milestone: "M3: Search & Polish"
tags:
  - cli
  - diagnostics
  - backup
depends_on: [T-002]
created: 2026-12-08
updated: 2026-12-08
---

## Goal &amp; Context

Keep multi-project configurations resilient over time by detecting broken symlinks, missing exclusions, or malformed frontmatter, and providing a one-command backup flow for private shadow workspaces.

## Implementation Details

- Implement `hangar doctor`:
  - Verify every project in `~/.hangar/config.json` has existing `repoPath` and `docsPath`.
  - For `shadow-symlink` projects, verify `<repoPath>/.hangar` is a valid symlink pointing to `docsPath` and `.hangar` is present in `<repoPath>/.git/info/exclude`.
  - Validate YAML frontmatter schemas across `project.md`, `tasks/*.md`, `tasks/archive/*.md`, and `decisions/*.md` and report duplicate task IDs or broken `depends_on` references.
  - Support `--fix` for safe repairs (re-creating a missing `.hangar` symlink or `.git/info/exclude` entry).
- Implement `hangar sync`:
  - Check if `~/.hangar/` is initialized as a Git repository.
  - Stage shadow/config changes, commit with a timestamped summary (only when dirty), and push if an `origin` remote is configured (with `--dry-run` option).

## Acceptance Criteria

- [ ] `hangar doctor` exits non-zero when a symlink is broken, `.git/info/exclude` is missing `.hangar`, or frontmatter validation fails, and `--fix` repairs symlink/exclude issues cleanly.
- [ ] `hangar sync --dry-run` reports pending shadow backup changes without mutating Git state.

## Implementation Notes

<!-- Filled when task is completed -->
