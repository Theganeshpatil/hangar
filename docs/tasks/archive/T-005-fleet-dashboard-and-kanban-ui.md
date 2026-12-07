---
id: T-005
title: Fleet Dashboard and Kanban / Table Web UI
status: done
priority: high
milestone: "M2: Hub & Web UI"
tags: [ui, dashboard, kanban]
depends_on: [T-004]
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Build the browser UI served by `hangar ui` so all imported projects, task boards, and Git statuses can be monitored and managed visually from one place with zero LLM tokens.

## Implementation Details

- Scaffold React + Vite + Tailwind CSS v4 frontend in `ui/` (single root `package.json`) building to `dist/ui/`, served as static assets with SPA history fallback by the Hub server (plus Vite dev proxy `/api -> http://127.0.0.1:4747`), and add `POST /api/projects/init`.
- **Theme & Accessibility:** Linear/Notion-inspired light & dark theme following system `prefers-color-scheme` by default with a smart two-state header toggle (`<meta name="color-scheme">`, inline FOUC-prevention script, `light-dark()` tokens), native `<dialog>` modals, and semantic responsive tables.
- **Fleet Dashboard view:**
  - Cards/table for every registered project showing name, project status, priority, completion %, active vs archived task counts, storage mode badge (`in-repo`, `shadow`, `shadow-symlink`), current Git branch, dirty/clean badge, and last commit summary/time.
  - "Import / Init Project" modal supporting folder path input + storage mode selector (`in-repo` vs `shadow-symlink` vs `shadow`) and both Import Existing and Initialize New workflows.
- **Project Workspace view:**
  - **Kanban Board** grouped by `not_started`, `in_progress`, `blocked`, and `done` (quick-archive action on `done`), supporting drag-and-drop that issues `PATCH` frontmatter updates with `expectedHash`. `in_progress` cards display a soft-lock indicator and block dragging/mutation until explicitly unlocked in-session; clicking any card or row opens a read-only Markdown Task Detail preview drawer (full split editor & Agent Handoff arrive in `T-006`).
  - **Table View** toggle with filters for priority, milestone, and tags, plus inline "+ New Task" creation.
  - **Docs Tab** displaying a recursive tree of all non-task `.md` files inside `<docsPath>` (e.g., `architecture.md`, `file-contract.md`, `mvp-plan.md`), plus an optional read-only link on Overview to the repo root `README.md`.
- Connect `/api/events` SSE stream so CLI or coding-agent file edits update cards and progress bars automatically in real time.

## Acceptance Criteria

- [x] Fleet Dashboard displays all registered projects with accurate completion % and live Git status badges.
- [x] `POST /api/projects/init` initializes a new repository (`in-repo`, `shadow`, or `shadow-symlink`) and surfaces it live on the Fleet Dashboard via SSE.
- [x] `in_progress` tasks are soft-locked against drag/mutation until explicitly unlocked; dragging an unlocked task to `done` preserves body bytes and supports Quick Archive.
- [x] Dragging a task card across columns updates the underlying `.md` frontmatter atomically without altering the Markdown body.
- [x] Docs tab lists all non-task `.md` files inside `<docsPath>` cleanly while excluding source code and dotfiles.
- [x] Editing a task file externally via CLI/editor updates the open UI within 1 second via SSE.

## Implementation Notes

- **Hub Backend (`src/server/hub.ts`):**
  - Added `POST /api/projects/init` wrapping `initProject()` + `hub.reloadConfig()` with `projects:changed` SSE broadcast.
  - Added static SPA asset serving from `dist/ui/` (resolved safely via `resolveSafePath`) with client-route `index.html` fallback, HTML fallback when unbuilt, and JSON `404` for unknown `/api/*` paths.
- **Tooling & Build (`package.json`, `vite.config.ts`, `tsconfig.ui.json`, `vitest.config.ts`):**
  - Configured single-repo Vite 7 + React 19 + Tailwind CSS v4 build outputting to `dist/ui/` alongside `dist/cli/` and `dist/server/`.
- **Web UI (`ui/`):**
  - `ui/index.html`, `ui/src/styles/app.css`, `ui/src/components/ThemeToggle.tsx`: System-default light/dark theme using `<meta name="color-scheme">`, inline FOUC-prevention script, and CSS `light-dark()` tokens with a smart two-state header toggle.
  - `ui/src/views/FleetDashboard.tsx` & `ui/src/components/ImportInitModal.tsx`: Cards/Table fleet overview with completion %, active/archived counts, storage mode badges, live Git branch/dirty/last-commit badges, manual Git refresh, and Import/Init modal.
  - `ui/src/views/ProjectWorkspace.tsx`, `ui/src/components/KanbanBoard.tsx`, `ui/src/components/TaskCard.tsx`, `ui/src/components/TaskTableView.tsx`, `ui/src/components/TaskDetailDrawer.tsx`, `ui/src/components/ProjectOverviewTab.tsx`, `ui/src/components/DocsTab.tsx`: 4-column Kanban with `in_progress` soft-lock + Unlock override, drag-and-drop `PATCH` with `expectedHash`, Quick Archive modal on `done`, filterable Table view with inline `+ New Task`, read-only Task Detail preview drawer, Overview with read-only repo `README.md` viewer, recursive non-task Docs tree, and live `/api/events` SSE synchronization.
- **Verification:**
  - `npm run typecheck`: passed (0 errors across server and UI tsconfigs).
  - `npm run build`: passed (server TypeScript + Vite production UI bundle in `dist/ui/`).
  - `npm test`: passed (11/11 test files, 52/52 tests across core, CLI, skill, Hub server init/SPA, and jsdom React UI tests).
  - Live browser E2E (`node dist/cli/index.js ui --port 4748` at `http://127.0.0.1:4748/`): verified Fleet Dashboard, light/dark toggle, Import/Init modal, Kanban drag-and-drop body preservation, `in_progress` soft-lock, Table filters + inline creation, Docs recursive tree, Overview `README.md`, and automatic live SSE board update on `hangar status` CLI mutation without page reload.
