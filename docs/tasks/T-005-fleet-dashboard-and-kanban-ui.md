---
id: T-005
title: Fleet Dashboard and Kanban / Table Web UI
status: not_started
priority: high
milestone: "M2: Hub & Web UI"
tags: [ui, dashboard, kanban]
depends_on: [T-004]
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Build the browser UI served by `hangar ui` so all imported projects, task boards, and Git statuses can be monitored and managed visually from one place with zero LLM tokens.

## Implementation Details

- Scaffold React + Vite + Tailwind CSS frontend served as static assets by the Hub server (with dev proxy support).
- **Fleet Dashboard view:**
  - Cards/table for every registered project showing name, project status, priority, completion %, active vs archived task counts, storage mode badge (`in-repo`, `shadow`, `shadow-symlink`), current Git branch, dirty/clean badge, and last commit summary/time.
  - "Import / Init Project" modal supporting folder path input + storage mode selector (`in-repo` vs `shadow-symlink` vs `shadow`).
- **Project Workspace view:**
  - **Kanban Board** grouped by `not_started`, `in_progress`, `blocked`, and `done` (quick-archive action on `done`), supporting drag-and-drop that issues `PATCH` frontmatter updates.
  - **Table View** toggle with filters for priority, milestone, and tags, plus inline "+ New Task" creation.
  - **Docs Tab** displaying a recursive tree of all non-task `.md` files inside `<docsPath>` (e.g., `architecture.md`, `file-contract.md`, `mvp-plan.md`), plus an optional read-only link on Overview to the repo root `README.md`.
- Connect `/api/events` SSE stream so CLI or coding-agent file edits update cards and progress bars automatically in real time.

## Acceptance Criteria

- [ ] Fleet Dashboard displays all registered projects with accurate completion % and live Git status badges.
- [ ] Dragging a task card across columns updates the underlying `.md` frontmatter atomically without altering the Markdown body.
- [ ] Docs tab lists all non-task `.md` files inside `<docsPath>` cleanly while excluding source code and dotfiles.
- [ ] Editing a task file externally via CLI/editor updates the open UI within 1 second via SSE.

## Implementation Notes

<!-- Filled when task is completed -->
