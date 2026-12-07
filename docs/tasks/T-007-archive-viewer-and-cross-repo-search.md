---
id: T-007
title: Archive viewer, progress timeline, and cross-repo search
status: not_started
priority: medium
milestone: "M3: Search & Polish"
tags: [ui, search, archive]
depends_on: [T-005]
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Provide fast access to completed task write-ups, chronological progress logs, and cross-project search from the Central Hub without ever loading archived history into coding agent contexts.

## Implementation Details

- Add a global command-palette search (`Cmd+K` / `/api/search?q=...`) indexing titles, tags, IDs, and bodies across all projects' active tasks, `tasks/archive/`, `decisions/`, and `progress.md`.
- Add **Archive** and **Progress Log** tabs inside each Project Workspace view:
  - List archived tasks with completion dates, commit SHAs, and full read-only spec/notes viewer.
  - Support an **Un-archive** action moving a task back to `tasks/` and rewriting `../../assets/` links back to `../assets/`.
  - Render `progress.md` timeline cleanly with quick entry creation.

## Acceptance Criteria

- [ ] Global search finds matches across both active and archived tasks across multiple registered repos in `<50ms` for typical portfolios.
- [ ] Un-archiving a task restores it to `tasks/`, sets `status: not_started` (or `in_progress`), removes `completed`, and fixes relative asset links.

## Implementation Notes

<!-- Filled when task is completed -->
