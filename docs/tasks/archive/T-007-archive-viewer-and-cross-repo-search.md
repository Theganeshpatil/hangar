---
id: T-007
title: Archive viewer, progress timeline, and cross-repo search
status: done
priority: medium
milestone: "M3: Search & Polish"
tags: [ui, search, archive]
depends_on: [T-005]
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Provide fast access to completed task write-ups, chronological progress logs, and cross-project search from the Central Hub without ever loading archived history into coding agent contexts.

## Implementation Details

- Add a global command-palette search (`Cmd+K` / `Ctrl+K` / `GET /api/search?q=...&type=...&project=...&limit=...`) indexing titles, tags, IDs, milestones, commit SHAs, and bodies across all projects' active tasks, `tasks/archive/`, `decisions/`, `progress.md`, general docs, and `project.md` entirely in memory, with type filter chips and project scope toggle.
- Add **Archive** and **Progress Log** tabs inside each Project Workspace view:
  - **Archive tab:** Split-pane browser (filterable/sortable archived task list with completion dates and commit SHAs on the left; full read-only Markdown spec/notes viewer resolving `../../assets/` images on the right).
  - **Un-archive:** Confirmation modal allowing target status selection (`not_started` default, `in_progress`, or `blocked`), moving the task back to `tasks/`, removing `completed`, and rewriting `../../assets/` links back to `../assets/`.
  - **Progress Log tab:** Date-grouped chronological timeline with clickable `T-NNN` task links, append-only inline **Quick Log Entry** form (`POST /api/projects/:id/progress`), and a read-only **Raw `progress.md`** toggle.

## Acceptance Criteria

- [x] Global search (`GET /api/search`) finds matches across active tasks, archived tasks (`tasks/archive/`), ADRs (`decisions/`), `progress.md`, general docs, and `project.md` across multiple registered repos in `<50ms` for typical portfolios.
- [x] Global `Cmd+K` / `Ctrl+K` command palette supports type filter chips, project scope toggle, keyboard navigation (`↑`/`↓`/`Enter`/`Esc`), highlighted snippets, and deep-linking directly to the matched project, tab, and item.
- [x] Archive tab displays a split-pane browser listing archived tasks with completion dates and commit SHAs, filter/sort controls, and a full read-only Markdown viewer (correctly resolving `../../assets/` images).
- [x] Un-archiving a task via the confirmation modal restores it to `tasks/`, sets `status` to `not_started`, `in_progress`, or `blocked`, removes `completed`, and rewrites `../../assets/` links back to `../assets/`.
- [x] Progress Log tab renders date-grouped entries with clickable `T-NNN` task links, supports append-only entry creation via inline Quick Log form (`POST /api/projects/:id/progress`), and provides a read-only Raw `progress.md` toggle.

## Implementation Notes

- **Backend search & progress API:**
  - Added `src/server/search.ts` (`buildProjectSearchDocs`, `executeSearch`, `SEARCH_RESULT_TYPES`) for pre-normalized, zero-I/O in-memory search across active tasks, archived tasks, ADRs, `progress.md`, general docs, and `project.md`.
  - Updated `src/server/indexer.ts` to privately cache `generalDocTexts` and incrementally rebuild `searchDocsByProject` on `indexProject`, `reindexFile`, and `removeProject` without bloating `/api/projects/:id` payloads.
  - Updated `src/server/hub.ts` and `src/server/index.ts` with `GET /api/search` (supporting `q`, `type`, `project`, `limit`) and `POST /api/projects/:id/progress` (calling `prependProgressEntry` + `hub.syncProjectFile`).
- **Web UI search palette, Archive viewer, & Progress Log timeline:**
  - Updated `ui/src/types/hub.ts`, `ui/src/api/client.ts`, `ui/src/components/AppHeader.tsx`, `ui/src/App.tsx`, and `ui/src/styles/app.css`.
  - Added `ui/src/components/GlobalSearchPalette.tsx` (`Cmd+K` / `Ctrl+K` native `<dialog>`, type filter chips, project scope toggle, keyboard navigation, safe `<mark>` highlights, deep-link routing).
  - Added `ui/src/components/ArchiveTab.tsx` and `ui/src/components/UnarchiveTaskModal.tsx`, plus Un-archive trigger in `ui/src/components/TaskDetailDrawer.tsx`.
  - Added `ui/src/components/ProgressTab.tsx` and wired Archive, Progress Log, and synchronous deep-link focus routing in `ui/src/views/ProjectWorkspace.tsx` and `ui/src/components/DocsTab.tsx`.
- **Verification:**
  - `npm run typecheck`: passed (0 errors).
  - `npm test`: 13/13 test files, 66/66 tests passing — including `tests/server/search.test.ts` (covering all 6 indexed types, live reindexing, and a 5-repo / >500-item `<50ms` benchmark), `tests/server/hub.test.ts` (`GET /api/search`, `POST /api/projects/:id/progress` + SSE), and `tests/ui/ui.test.tsx`.
  - `npm run build`: server and Vite UI production bundles built cleanly.
